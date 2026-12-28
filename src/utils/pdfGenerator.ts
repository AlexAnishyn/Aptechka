import type { AptetchkaDatabase, FamilyMember } from '../types/models';
import { calculateAdherencePercent, MEAL_LABELS, toIsoDate } from './scheduleEngine';

function asciiBytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Pure binary PDF 1.4 packager wrapping one or more JPEG page buffers into an A4 PDF.
 * Zero font-encoding issues with Russian Cyrillic because pages are rasterized cleanly on canvas.
 */
export function buildPdfFromJpegPages(
  pages: Array<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }>,
): Uint8Array {
  const pageWidthPt = 595.28; // A4 width in points
  const pageHeightPt = 841.89; // A4 height in points

  const objects: Array<{ id: number; body: Uint8Array }> = [];
  const pageIds: number[] = [];

  // Object 1: Catalog, Object 2: Pages tree (filled after pages)
  let nextId = 3;

  for (const page of pages) {
    const imgId = nextId++;
    const contentId = nextId++;
    const pageId = nextId++;
    pageIds.push(pageId);

    const imgHeader = asciiBytes(
      `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`,
    );
    const imgFooter = asciiBytes('\nendstream');
    objects.push({
      id: imgId,
      body: concatBytes([imgHeader, page.jpegBytes, imgFooter]),
    });

    const contentStream = `q\n${pageWidthPt.toFixed(2)} 0 0 ${pageHeightPt.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = asciiBytes(contentStream);
    objects.push({
      id: contentId,
      body: asciiBytes(
        `<< /Length ${contentBytes.length} >>\nstream\n${contentStream}endstream`,
      ),
    });

    objects.push({
      id: pageId,
      body: asciiBytes(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt.toFixed(2)} ${pageHeightPt.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    });
  }

  const allObjects = [
    { id: 1, body: asciiBytes('<< /Type /Catalog /Pages 2 0 R >>') },
    {
      id: 2,
      body: asciiBytes(
        `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
      ),
    },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  const chunks: Uint8Array[] = [asciiBytes('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;

  for (const obj of allObjects) {
    offsets.push(cursor);
    const prefix = asciiBytes(`${obj.id} 0 obj\n`);
    const suffix = asciiBytes('\nendobj\n');
    chunks.push(prefix, obj.body, suffix);
    cursor += prefix.length + obj.body.length + suffix.length;
  }

  const xrefOffset = cursor;
  const xrefLines = [`xref\n0 ${allObjects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(asciiBytes(xrefLines.join('') + trailer));

  return concatBytes(chunks);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

/**
 * Renders a crisp high-DPI Russian clinical report directly to a real PDF binary Blob
 * (works both in desktop browsers and inside Capacitor Android WebView without window.print()).
 */
export function generateDoctorReportPdf(
  db: AptetchkaDatabase,
  member: FamilyMember | undefined,
  periodDays: number,
): { bytes: Uint8Array; filename: string } {
  const width = 1240; // ~150 DPI A4
  const height = 1754;
  const margin = 76;
  const contentWidth = width - margin * 2;
  const todayStr = toIsoDate(new Date());

  const memberId = member?.id || db.active_member_id;
  const memberLogs = db.intake_logs.filter((l) => !l.member_id || l.member_id === memberId);
  const adherence = calculateAdherencePercent(memberLogs, periodDays);
  const activeCourses = db.courses
    .filter((c) => c.is_active && (!c.member_id || c.member_id === memberId))
    .map((c) => ({
      course: c,
      med: db.medications.find((m) => m.id === c.medication_id),
    }))
    .filter((x) => Boolean(x.med));

  const cutoff = Date.now() - periodDays * 86_400_000;
  const diaryRows = db.health_diary
    .filter(
      (e) =>
        (!e.member_id || e.member_id === memberId) &&
        Date.parse(e.recorded_at) >= cutoff,
    )
    .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
    .slice(0, 18);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен для генерации PDF');
  }

  // Page background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#F3FAF6';
  ctx.fillRect(margin, margin, contentWidth, 148);
  ctx.strokeStyle = '#C6E5D5';
  ctx.lineWidth = 2;
  ctx.strokeRect(margin, margin, contentWidth, 148);

  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 34px "Manrope", Arial, sans-serif';
  ctx.fillText('Лист контроля приёма лекарств и самочувствия', margin + 28, margin + 56);

  ctx.fillStyle = '#52605A';
  ctx.font = '22px "Golos Text", Arial, sans-serif';
  ctx.fillText(
    `Приложение Aptechka · Дата формирования: ${todayStr} · Период: ${periodDays} дн.`,
    margin + 28,
    margin + 100,
  );

  ctx.fillStyle = '#2E7D5B';
  ctx.font = 'bold 34px "JetBrains Mono", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${adherence}%`, margin + contentWidth - 28, margin + 78);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#52605A';
  ctx.fillText('дисциплина приёма', margin + contentWidth - 28, margin + 112);
  ctx.textAlign = 'left';

  let y = margin + 188;

  // Patient Box + Medical Card Diagnoses
  const patientName = member?.name || db.profile.name || 'Не указано';
  const birthYear = member?.birth_year ?? db.profile.birth_year;
  const sexTag =
    member?.sex === 'female' ? ' · Жен.' : member?.sex === 'male' ? ' · Муж.' : '';
  const bloodType = member?.blood_type ? ` · Кровь: ${member.blood_type}` : '';
  const memberConditions = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  );
  const diagnosesText =
    memberConditions.length > 0
      ? memberConditions
          .slice(0, 5)
          .map((c) => `${c.name}${c.icd_code ? ` (${c.icd_code})` : ''}`)
          .join('; ')
      : member?.chronic_conditions || db.profile.chronic_conditions || 'Не указано';
  const allergies = member?.allergies || db.profile.allergies || 'Не указано';

  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(margin, y, contentWidth, 146);
  ctx.strokeStyle = '#E6E1D8';
  ctx.strokeRect(margin, y, contentWidth, 146);

  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 23px Arial, sans-serif';
  ctx.fillText(
    `Пациент: ${patientName}${birthYear ? ` (${birthYear} г.р.)` : ''}${sexTag}${bloodType}`,
    margin + 24,
    y + 40,
  );
  ctx.font = '19px Arial, sans-serif';
  ctx.fillStyle = '#1C2421';
  const diagLines = wrapLines(ctx, `Особенности здоровья: ${diagnosesText}`, contentWidth - 48);
  ctx.fillText(diagLines[0] || '—', margin + 24, y + 74);
  if (diagLines[1]) {
    ctx.fillStyle = '#52605A';
    ctx.fillText(diagLines[1].slice(0, 92), margin + 24, y + 100);
  }
  ctx.fillStyle = '#C94436';
  ctx.fillText(`Аллергии: ${allergies.slice(0, 86)}`, margin + 24, y + 130);

  y += 182;

  // Section 1: Active Courses
  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`1. Активные курсы препаратов (${activeCourses.length})`, margin, y);
  y += 18;

  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(margin, y, contentWidth, 44);
  ctx.strokeStyle = '#D8D2C8';
  ctx.strokeRect(margin, y, contentWidth, 44);
  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.fillText('Препарат / МНН', margin + 16, y + 29);
  ctx.fillText('Дозировка', margin + 510, y + 29);
  ctx.fillText('Время и связь с едой', margin + 740, y + 29);
  y += 44;

  ctx.font = '19px Arial, sans-serif';
  for (const { course, med } of activeCourses.slice(0, 9)) {
    const rowH = 52;
    ctx.strokeStyle = '#E6E1D8';
    ctx.strokeRect(margin, y, contentWidth, rowH);
    ctx.fillStyle = '#1C2421';
    ctx.fillText(`${med!.name} (${med!.dosage})`.slice(0, 38), margin + 16, y + 23);
    ctx.fillStyle = '#52605A';
    ctx.font = '16px Arial, sans-serif';
    ctx.fillText(med!.inn.slice(0, 44), margin + 16, y + 43);
    ctx.font = '19px Arial, sans-serif';
    ctx.fillStyle = '#1C2421';
    ctx.fillText(course.dose_text.slice(0, 20), margin + 510, y + 32);
    ctx.fillText(
      `${course.times.join(', ')} · ${MEAL_LABELS[course.meal_relation]}`.slice(0, 34),
      margin + 740,
      y + 32,
    );
    y += rowH;
  }

  y += 44;

  // Section 2: Health Diary
  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`2. Дневник самочувствия за ${periodDays} дн.`, margin, y);
  y += 18;

  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(margin, y, contentWidth, 44);
  ctx.strokeStyle = '#D8D2C8';
  ctx.strokeRect(margin, y, contentWidth, 44);
  ctx.fillStyle = '#1C2421';
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.fillText('Дата и время', margin + 16, y + 29);
  ctx.fillText('Показатель', margin + 270, y + 29);
  ctx.fillText('Заметка / самочувствие', margin + 580, y + 29);
  y += 44;

  ctx.font = '18px Arial, sans-serif';
  for (const row of diaryRows) {
    if (y > height - 110) break;
    const rowH = 44;
    ctx.strokeStyle = '#E6E1D8';
    ctx.strokeRect(margin, y, contentWidth, rowH);
    const dt = new Date(row.recorded_at).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    const valStr =
      row.type === 'bp'
        ? `АД ${row.value_primary}/${row.value_secondary}${row.pulse ? `, пульс ${row.pulse}` : ''}`
        : row.type === 'temp'
          ? `Темп. ${row.value_primary} °C`
          : row.type === 'spo2'
            ? `SpO2 ${row.value_primary}%`
            : 'Симптом';
    ctx.fillStyle = '#52605A';
    ctx.fillText(dt, margin + 16, y + 28);
    ctx.fillStyle = '#1C2421';
    ctx.fillText(valStr, margin + 270, y + 28);
    const noteLine = wrapLines(ctx, row.note || '—', contentWidth - 600)[0];
    ctx.fillStyle = '#52605A';
    ctx.fillText(noteLine.slice(0, 48), margin + 580, y + 28);
    y += rowH;
  }

  // Footer
  ctx.fillStyle = '#52605A';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillText(
    'Документ сформирован локально в приложении Aptechka и предназначен для показа лечащему врачу.',
    margin,
    height - 46,
  );

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const jpegBase64 = dataUrl.split(',')[1] || '';
  const jpegBytes = base64ToBytes(jpegBase64);
  const pdfBytes = buildPdfFromJpegPages([{ jpegBytes, widthPx: width, heightPx: height }]);

  return {
    bytes: pdfBytes,
    filename: `aptechka-report-${todayStr}.pdf`,
  };
}
