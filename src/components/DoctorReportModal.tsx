import React, { useMemo, useState } from 'react';
import { Download, Loader2, Printer, Share2, X } from 'lucide-react';
import type { AptetchkaDatabase, FamilyMember } from '../types/models';
import { calculateAdherencePercent, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';
import { generateDoctorReportPdf } from '../utils/pdfGenerator';
import { isRunningInNativeApk, saveOrSharePdfFile } from '../utils/nativeBridge';

interface DoctorReportModalProps {
  db: AptetchkaDatabase;
  member: FamilyMember;
  periodDays: number;
  onClose: () => void;
}

export const DoctorReportModal: React.FC<DoctorReportModalProps> = ({
  db,
  member,
  periodDays,
  onClose,
}) => {
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const memberLogs = useMemo(
    () => db.intake_logs.filter((l) => !l.member_id || l.member_id === member.id),
    [db.intake_logs, member.id],
  );

  const adherence = useMemo(
    () => calculateAdherencePercent(memberLogs, periodDays),
    [memberLogs, periodDays],
  );

  const recentDiary = useMemo(() => {
    const cutoff = Date.now() - periodDays * 86_400_000;
    return db.health_diary
      .filter(
        (e) =>
          (!e.member_id || e.member_id === member.id) &&
          Date.parse(e.recorded_at) >= cutoff,
      )
      .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  }, [db.health_diary, member.id, periodDays]);

  const activeCourses = useMemo(
    () =>
      db.courses
        .filter((c) => c.is_active && (!c.member_id || c.member_id === member.id))
        .map((c) => ({
          course: c,
          med: db.medications.find((m) => m.id === c.medication_id),
        }))
        .filter((x) => Boolean(x.med)),
    [db.courses, db.medications, member.id],
  );

  const memberConditions = useMemo(
    () => (db.medical_conditions || []).filter((c) => !c.member_id || c.member_id === member.id),
    [db.medical_conditions, member.id],
  );

  const todayStr = toIsoDate(new Date());
  const inApk = isRunningInNativeApk();

  const handleExportRealPdf = async () => {
    setExporting(true);
    setExportNote(null);
    try {
      const { bytes, filename } = generateDoctorReportPdf(db, member, periodDays);
      const { sharedNatively } = await saveOrSharePdfFile(bytes, filename);
      setExportNote(
        sharedNatively
          ? `PDF-файл «${filename}» подготовлен и открыт в меню «Поделиться».`
          : `Готовый PDF-файл «${filename}» сохранён на устройство.`,
      );
    } catch (err) {
      setExportNote(
        err instanceof Error ? err.message : 'Не удалось сформировать PDF-файл.',
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-report-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-7 shadow-xl space-y-5">
        <div className="no-print flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
          <div>
            <h2 id="doctor-report-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
              Отчёт для врача (PDF)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Формируется настоящий файл .pdf прямо на телефоне без интернета
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть отчёт для врача"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Clinical Sheet (always crisp paper style for clinical clarity) */}
        <div
          id="doctor-report-printable"
          className="space-y-6 rounded-2xl bg-white text-[#1C2421] border border-[#DFD8CC] p-4 sm:p-6"
        >
          <div className="flex flex-wrap justify-between gap-4 border-b border-[#DFD8CC] pb-4">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1C2421]">
                Лист контроля приёма и самочувствия
              </h1>
              <p className="text-sm text-[#52605A] mt-1">
                Сформировано в приложении «Аптечка» · Дата: {todayStr} · Период: {periodDays} дней
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#52605A]">Соблюдение графика</p>
              <p className="font-mono-num text-2xl font-bold text-[#2E7D5B]">{adherence}%</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-[#FAF8F5] rounded-2xl p-4 border border-[#E6E1D8]">
            <div>
              <span className="text-[#52605A]">Пациент:</span>{' '}
              <strong>{member.name || 'Не указано'}</strong>
            </div>
            <div>
              <span className="text-[#52605A]">Год рождения / кровь:</span>{' '}
              <strong className="font-mono-num">
                {member.birth_year || '—'}
                {member.blood_type ? ` · ${member.blood_type}` : ''}
              </strong>
            </div>
            <div>
              <span className="text-[#52605A]">Хронические особенности:</span>{' '}
              <strong>{member.chronic_conditions || 'Не указано'}</strong>
            </div>
            <div>
              <span className="text-[#52605A]">Аллергии:</span>{' '}
              <strong className="text-[#B23326]">{member.allergies || 'Не указано'}</strong>
            </div>
          </div>

          {memberConditions.length > 0 && (
            <div>
              <h2 className="font-display text-lg font-bold mb-2">
                Диагнозы из Медкарты ({memberConditions.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] text-left">
                      <th className="p-2.5 border border-[#E6E1D8]">Диагноз</th>
                      <th className="p-2.5 border border-[#E6E1D8]">МКБ-10 / Статус</th>
                      <th className="p-2.5 border border-[#E6E1D8]">Врач / дата</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberConditions.map((cond) => (
                      <tr key={cond.id}>
                        <td className="p-2.5 border border-[#E6E1D8]">
                          <strong>{cond.name}</strong>
                          {cond.notes ? <p className="text-xs text-[#52605A]">{cond.notes}</p> : null}
                        </td>
                        <td className="p-2.5 border border-[#E6E1D8] font-mono-num">
                          {cond.icd_code || '—'} ·{' '}
                          {cond.status === 'chronic'
                            ? 'Хроническое'
                            : cond.status === 'active'
                              ? 'В лечении'
                              : cond.status === 'remission'
                                ? 'Ремиссия'
                                : 'Перенесено'}
                        </td>
                        <td className="p-2.5 border border-[#E6E1D8] text-[#52605A]">
                          {cond.doctor_info || '—'}
                          {cond.diagnosed_date ? ` (${cond.diagnosed_date})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h2 className="font-display text-lg font-bold mb-2">Активные курсы препаратов</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] text-left">
                    <th className="p-2.5 border border-[#E6E1D8]">Препарат и МНН</th>
                    <th className="p-2.5 border border-[#E6E1D8]">Дозировка</th>
                    <th className="p-2.5 border border-[#E6E1D8]">Режим приёма</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCourses.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-3 border border-[#E6E1D8] text-[#52605A]">
                        Нет активных курсов
                      </td>
                    </tr>
                  ) : (
                    activeCourses.map(({ course, med }) => (
                      <tr key={course.id}>
                        <td className="p-2.5 border border-[#E6E1D8]">
                          <strong>{med!.name}</strong> ({med!.inn})
                        </td>
                        <td className="p-2.5 border border-[#E6E1D8]">{course.dose_text}</td>
                        <td className="p-2.5 border border-[#E6E1D8]">
                          <span className="font-mono-num">{course.times.join(', ')}</span> ·{' '}
                          {MEAL_LABELS[course.meal_relation]}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold mb-2">
              Дневник показателей за {periodDays} дней
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] text-left">
                    <th className="p-2.5 border border-[#E6E1D8]">Дата и время</th>
                    <th className="p-2.5 border border-[#E6E1D8]">Показатель</th>
                    <th className="p-2.5 border border-[#E6E1D8]">Заметка</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDiary.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-3 border border-[#E6E1D8] text-[#52605A]">
                        За выбранный период записей нет
                      </td>
                    </tr>
                  ) : (
                    recentDiary.map((row) => (
                      <tr key={row.id}>
                        <td className="p-2.5 border border-[#E6E1D8] font-mono-num whitespace-nowrap">
                          {new Date(row.recorded_at).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="p-2.5 border border-[#E6E1D8] font-mono-num font-semibold">
                          {row.type === 'bp'
                            ? `АД ${row.value_primary}/${row.value_secondary}${row.pulse ? `, пульс ${row.pulse}` : ''}`
                            : row.type === 'temp'
                              ? `Темп. ${row.value_primary} °C`
                              : row.type === 'sugar'
                                ? `Сахар ${row.value_primary} ммоль/л`
                                : 'Симптом'}
                        </td>
                        <td className="p-2.5 border border-[#E6E1D8]">{row.note}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {exportNote && (
          <p className="no-print text-sm font-medium text-[var(--accent-text)]">{exportNote}</p>
        )}

        <div className="no-print flex flex-wrap justify-end gap-3 pt-3 border-t border-[var(--border-soft)]">
          {!inApk && (
            <button
              type="button"
              onClick={() => window.print()}
              className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold inline-flex items-center gap-2"
            >
              <Printer className="w-4 h-4" />
              <span>Печать</span>
            </button>
          )}
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportRealPdf}
            className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center gap-2"
          >
            {exporting ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : inApk ? (
              <Share2 className="w-5 h-5" />
            ) : (
              <Download className="w-5 h-5" />
            )}
            <span>{inApk ? 'Отправить PDF-отчёт врачу' : 'Скачать настоящий PDF (.pdf)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
