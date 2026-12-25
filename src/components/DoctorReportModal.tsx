import React, { useMemo } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { AptetchkaDatabase } from '../types/models';
import { calculateAdherencePercent, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';

interface DoctorReportModalProps {
  db: AptetchkaDatabase;
  periodDays: number;
  onClose: () => void;
}

export const DoctorReportModal: React.FC<DoctorReportModalProps> = ({
  db,
  periodDays,
  onClose,
}) => {
  const adherence = useMemo(
    () => calculateAdherencePercent(db.intake_logs, periodDays),
    [db.intake_logs, periodDays],
  );

  const recentDiary = useMemo(() => {
    const cutoff = Date.now() - periodDays * 86_400_000;
    return db.health_diary
      .filter((e) => Date.parse(e.recorded_at) >= cutoff)
      .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  }, [db.health_diary, periodDays]);

  const activeCourses = useMemo(
    () =>
      db.courses
        .filter((c) => c.is_active)
        .map((c) => ({
          course: c,
          med: db.medications.find((m) => m.id === c.medication_id),
        }))
        .filter((x) => Boolean(x.med)),
    [db.courses, db.medications],
  );

  const todayStr = toIsoDate(new Date());

  const handleDownloadHtml = () => {
    const el = document.getElementById('doctor-report-printable');
    if (!el) return;
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт для врача — ${todayStr}</title><style>body{font-family:Arial,sans-serif;color:#1C2421;max-width:800px;margin:24px auto;padding:16px;line-height:1.5}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #D8D2C8;padding:8px;text-align:left;font-size:14px}th{background:#FAF8F5}h1,h2{margin:0 0 8px}</style></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aptechka-doctor-report-${todayStr}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C2421]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-report-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-7 shadow-xl space-y-5">
        <div className="no-print flex items-center justify-between gap-3 pb-3 border-b border-[#E6E1D8]">
          <h2 id="doctor-report-title" className="font-display text-xl font-bold text-[#1C2421]">
            Отчёт для врача (PDF / Печать)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть отчёт для врача"
            className="w-11 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Clinical Sheet */}
        <div id="doctor-report-printable" className="space-y-6 text-[#1C2421]">
          <div className="flex flex-wrap justify-between gap-4 border-b border-[#E6E1D8] pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold">Лист контроля приёма и самочувствия</h1>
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
              <strong>{db.profile.name || 'Не указано'}</strong>
            </div>
            <div>
              <span className="text-[#52605A]">Год рождения:</span>{' '}
              <strong className="font-mono-num">{db.profile.birth_year || '—'}</strong>
            </div>
            <div>
              <span className="text-[#52605A]">Хронические особенности:</span>{' '}
              <strong>{db.profile.chronic_conditions || 'Не указано'}</strong>
            </div>
            <div>
              <span className="text-[#52605A]">Аллергии:</span>{' '}
              <strong>{db.profile.allergies || 'Не указано'}</strong>
            </div>
          </div>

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
                  {activeCourses.map(({ course, med }) => (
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
                  ))}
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
                  {recentDiary.map((row) => (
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap justify-end gap-3 pt-3 border-t border-[#E6E1D8]">
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EFEAE0] text-[#1C2421] font-semibold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Скачать файл отчёта</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold inline-flex items-center gap-2"
          >
            <Printer className="w-5 h-5" />
            <span>Распечатать / Сохранить PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
