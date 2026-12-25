import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  HeartHandshake,
  Loader2,
  PhoneCall,
  Send,
  Share2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type { AppSettings, AptetchkaDatabase, UserProfile } from '../types/models';
import { checkAiHealth } from '../services/aiClient';
import { exportDatabaseJson, parseImportedDatabaseJson } from '../data/localDb';

interface SettingsModalProps {
  db: AptetchkaDatabase;
  onUpdateProfile: (profile: UserProfile) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onImportDatabase: (nextDb: AptetchkaDatabase) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  db,
  onUpdateProfile,
  onUpdateSettings,
  onImportDatabase,
  onClose,
}) => {
  const [profile, setProfile] = useState<UserProfile>({ ...db.profile });
  const [settings, setSettings] = useState<AppSettings>({
    ...db.settings,
    care: { ...db.settings.care },
  });
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [checkingAi, setCheckingAi] = useState(false);
  const [telegramStatus, setTelegramStatus] = useState<string | null>(null);
  const [sendingTg, setSendingTg] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveAll = () => {
    onUpdateProfile(profile);
    onUpdateSettings(settings);
    onClose();
  };

  const handleCheckConnection = async () => {
    setCheckingAi(true);
    setAiStatus(null);
    const res = await checkAiHealth();
    setCheckingAi(false);
    if (res.available) {
      setAiStatus('Соединение с ИИ-сервером активно. Распознавание и советчик готовы к работе.');
    } else {
      setAiStatus(
        'Серверный ИИ сейчас недоступен — включите Демо-режим ниже, чтобы тестировать все функции офлайн.',
      );
    }
  };

  const handleExportJson = () => {
    const json = exportDatabaseJson({ ...db, profile, settings });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aptechka-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsed = parseImportedDatabaseJson(reader.result);
      if (parsed.ok) {
        onImportDatabase(parsed.data);
        setProfile(parsed.data.profile);
        setSettings(parsed.data.settings);
        setImportStatus({ ok: true, text: 'Резервная копия успешно загружена!' });
      } else {
        setImportStatus({ ok: false, text: parsed.error });
      }
    };
    reader.readAsText(file);
  };

  const handleSendTestTelegram = async () => {
    setSendingTg(true);
    setTelegramStatus(null);
    try {
      const res = await fetch('/api/care/telegram-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: settings.care.telegram_bot_token,
          chatId: settings.care.telegram_chat_id,
          text: `Аптечка (Режим заботы): тестовое сообщение от ${profile.name || 'пользователя'}. Оповещения о пропущенных приёмах подключены.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTelegramStatus(data.error || 'Не удалось отправить сообщение в Telegram.');
      } else {
        setTelegramStatus('Тестовое оповещение успешно отправлено близкому в Telegram.');
      }
    } catch {
      setTelegramStatus('Нет связи с сервером Telegram.');
    } finally {
      setSendingTg(false);
    }
  };

  const handleShareStatus = async () => {
    const text = `Аптечка (${profile.name || 'Профиль'}): активных курсов — ${db.courses.filter((c) => c.is_active).length}, препаратов в аптечке — ${db.medications.length}.`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Статус приёма лекарств', text });
      } else {
        await navigator.clipboard.writeText(text);
        setTelegramStatus('Сводка статуса скопирована — вставьте её в любой мессенджер.');
      }
    } catch {
      // cancelled
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C2421]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E6E1D8]">
          <div>
            <h2 id="settings-title" className="font-display text-xl sm:text-2xl font-bold text-[#1C2421]">
              Настройки и режим заботы
            </h2>
            <p className="text-sm text-[#52605A]">
              Все данные хранятся локально на вашем устройстве.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            className="w-11 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Local Health Profile */}
        <section className="space-y-3">
          <h3 className="font-display font-bold text-base text-[#1C2421]">Профиль здоровья</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[#52605A] mb-1">
                Имя и отчество
              </label>
              <input
                id="prof-name"
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>
            <div>
              <label htmlFor="prof-year" className="block text-xs font-medium text-[#52605A] mb-1">
                Год рождения
              </label>
              <input
                id="prof-year"
                type="number"
                value={profile.birth_year ?? ''}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    birth_year: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
              />
            </div>
            <div>
              <label htmlFor="prof-chronic" className="block text-xs font-medium text-[#52605A] mb-1">
                Хронические особенности
              </label>
              <input
                id="prof-chronic"
                type="text"
                value={profile.chronic_conditions}
                onChange={(e) => setProfile({ ...profile, chronic_conditions: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>
            <div>
              <label htmlFor="prof-allergy" className="block text-xs font-medium text-[#52605A] mb-1">
                Аллергии и непереносимость
              </label>
              <input
                id="prof-allergy"
                type="text"
                value={profile.allergies}
                onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>
          </div>
        </section>

        {/* 2. Accessibility & Alarms */}
        <section className="space-y-3 pt-2 border-t border-[#E6E1D8]">
          <h3 className="font-display font-bold text-base text-[#1C2421]">
            Интерфейс и напоминания
          </h3>
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[#1C2421]">Крупный режим (Senior Mode)</p>
                <p className="text-xs text-[#52605A]">Увеличенный шрифт и крупные кнопки</p>
              </div>
              <input
                type="checkbox"
                checked={settings.senior_mode}
                onChange={(e) => setSettings({ ...settings, senior_mode: e.target.checked })}
                className="w-5 h-5 accent-[#2E7D5B]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[#1C2421]">Голосовая озвучка напоминаний</p>
                <p className="text-xs text-[#52605A]">Зачитывает вслух название, цвет и форму таблетки</p>
              </div>
              <input
                type="checkbox"
                checked={settings.voice_readout}
                onChange={(e) => setSettings({ ...settings, voice_readout: e.target.checked })}
                className="w-5 h-5 accent-[#2E7D5B]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[#1C2421]">Полноэкранный будильник</p>
                <p className="text-xs text-[#52605A]">Усиленный звуковой сигнал для критичных курсов</p>
              </div>
              <input
                type="checkbox"
                checked={settings.fullscreen_alarm_override}
                onChange={(e) =>
                  setSettings({ ...settings, fullscreen_alarm_override: e.target.checked })
                }
                className="w-5 h-5 accent-[#2E7D5B]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="low-stock" className="block text-xs font-medium text-[#52605A] mb-1">
                Порог малого остатка (шт.)
              </label>
              <input
                id="low-stock"
                type="number"
                min={1}
                value={settings.low_stock_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, low_stock_threshold: Math.max(1, Number(e.target.value)) })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="exp-days" className="block text-xs font-medium text-[#52605A] mb-1">
                Предупреждать о сроке (дней)
              </label>
              <input
                id="exp-days"
                type="number"
                min={7}
                value={settings.expiry_warning_days}
                onChange={(e) =>
                  setSettings({ ...settings, expiry_warning_days: Math.max(7, Number(e.target.value)) })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num"
              />
            </div>
          </div>
        </section>

        {/* 3. Care Mode */}
        <section className="space-y-3 pt-2 border-t border-[#E6E1D8]">
          <div className="flex items-center gap-2 text-[#2E7D5B]">
            <HeartHandshake className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[#1C2421]">
              Режим заботы (связь с близким)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="care-name" className="block text-xs font-medium text-[#52605A] mb-1">
                Имя близкого человека
              </label>
              <input
                id="care-name"
                type="text"
                value={settings.care.contact_name}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, contact_name: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]"
              />
            </div>
            <div>
              <label htmlFor="care-phone" className="block text-xs font-medium text-[#52605A] mb-1">
                Телефон для быстрого звонка
              </label>
              <input
                id="care-phone"
                type="tel"
                value={settings.care.contact_phone}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, contact_phone: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="tg-token" className="block text-xs font-medium text-[#52605A] mb-1">
                Telegram Bot Token (необязательно)
              </label>
              <input
                id="tg-token"
                type="password"
                value={settings.care.telegram_bot_token}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, telegram_bot_token: e.target.value },
                  })
                }
                placeholder="Для авто-оповещения при пропуске"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]"
              />
            </div>
            <div>
              <label htmlFor="tg-chat" className="block text-xs font-medium text-[#52605A] mb-1">
                Telegram Chat ID родственника
              </label>
              <input
                id="tg-chat"
                type="text"
                value={settings.care.telegram_chat_id}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, telegram_chat_id: e.target.value },
                  })
                }
                placeholder="Например: 123456789"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {settings.care.contact_phone && (
              <a
                href={`tel:${settings.care.contact_phone}`}
                className="min-h-[44px] px-4 rounded-xl bg-[#E7F4EE] text-[#2E7D5B] text-sm font-semibold inline-flex items-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Позвонить близкому</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleShareStatus}
              className="min-h-[44px] px-4 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421] text-sm font-semibold inline-flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              <span>Отправить сводку в мессенджер</span>
            </button>
            {settings.care.telegram_bot_token && settings.care.telegram_chat_id && (
              <button
                type="button"
                disabled={sendingTg}
                onClick={handleSendTestTelegram}
                className="min-h-[44px] px-4 rounded-xl bg-[#1C2421] text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                {sendingTg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Тест в Telegram</span>
              </button>
            )}
          </div>
          {telegramStatus && <p className="text-sm text-[#2E7D5B] font-medium">{telegramStatus}</p>}
        </section>

        {/* 4. JSON Backup Export / Import */}
        <section className="space-y-3 pt-2 border-t border-[#E6E1D8]">
          <h3 className="font-display font-bold text-base text-[#1C2421]">
            Экспорт и импорт аптечки (JSON)
          </h3>
          <p className="text-sm text-[#52605A]">
            Родственник может настроить курсы на своём телефоне, выгрузить один файл JSON и переслать его для быстрой загрузки.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[46px] px-4 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[#2E7D5B]" />
              <span>Скачать резервную копию (JSON)</span>
            </button>
            <label className="min-h-[46px] px-4 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4 text-[#2E7D5B]" />
              <span>Загрузить из JSON</span>
              <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </label>
          </div>
          {importStatus && (
            <p className={`text-sm font-medium ${importStatus.ok ? 'text-[#2E7D5B]' : 'text-[#C94436]'}`}>
              {importStatus.text}
            </p>
          )}
        </section>

        {/* 5. AI Mode Settings (No API key UI per platform security) */}
        <section className="space-y-3 pt-2 border-t border-[#E6E1D8]">
          <h3 className="font-display font-bold text-base text-[#1C2421]">
            Режим работы ИИ-функций
          </h3>
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] cursor-pointer">
            <div>
              <p className="font-semibold text-sm text-[#1C2421]">Демо-режим (офлайн-примеры)</p>
              <p className="text-xs text-[#52605A]">
                Позволяет мгновенно тестировать распознавание рецептов, коробок и советчика без интернета.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.demo_mode}
              onChange={(e) => setSettings({ ...settings, demo_mode: e.target.checked })}
              className="w-5 h-5 accent-[#2E7D5B]"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={checkingAi}
              onClick={handleCheckConnection}
              className="min-h-[44px] px-4 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2"
            >
              {checkingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4 text-[#2E7D5B]" />}
              <span>Проверить соединение с ИИ</span>
            </button>
          </div>
          {aiStatus && (
            <p className="text-sm text-[#52605A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2E7D5B] shrink-0" />
              <span>{aiStatus}</span>
            </p>
          )}
        </section>

        <div className="flex justify-end gap-3 pt-3 border-t border-[#E6E1D8]">
          <button
            type="button"
            onClick={onClose}
            className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] font-semibold"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold"
          >
            Сохранить настройки
          </button>
        </div>
      </div>
    </div>
  );
};
