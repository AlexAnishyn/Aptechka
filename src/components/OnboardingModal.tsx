import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Eye, Sparkles } from 'lucide-react';
import { PillAvatar } from './PillAvatar';
import { AptechkaLogo } from './AptechkaLogo';

interface OnboardingModalProps {
  onComplete: (options: { seniorMode: boolean; loadDemoData: boolean }) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ onComplete }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [seniorMode, setSeniorMode] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('senior-mode', seniorMode);
  }, [seniorMode]);

  return (
    <div
      className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-6 transition-all"
      data-testid="onboarding-screen"
    >
      <div className="w-full max-w-2xl rounded-[24px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-2">
          <AptechkaLogo size={34} />
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
              {seniorMode ? 'Крупный шрифт' : 'Обычный шрифт'}
            </span>
            <span className="text-sm font-medium text-[var(--text-secondary)] tabular-nums">Шаг {step} из 2</span>
          </div>
        </div>

        {step === 1 ? (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] leading-tight">
                Выберите удобный размер интерфейса
              </h1>
              <p className="text-base text-[var(--text-secondary)]">
                Размер шрифта, тёмную тему и стиль оформления можно в любой момент переключить в «Настройках».
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setSeniorMode(false)}
                className={`text-left rounded-[20px] p-5 border-2 transition-colors space-y-3 ${
                  !seniorMode
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-lg text-[var(--text-primary)]">Обычный режим</span>
                  {!seniorMode && <Check className="w-5 h-5 text-[var(--accent-text)]" />}
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  Спокойный читаемый размер текста, больше карточек помещается на одном экране.
                </p>
                <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3 flex items-center gap-3">
                  <PillAvatar formType="tablet_round" colorPrimary="#FFFFFF" hasScoreLine size={42} />
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--text-primary)]">Амлодипин 5 мг</p>
                    <p className="text-xs text-[var(--text-secondary)]">1 таблетка · После завтрака</p>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSeniorMode(true)}
                className={`text-left rounded-[20px] p-5 border-2 transition-colors space-y-3 ${
                  seniorMode
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-xl text-[var(--text-primary)] flex items-center gap-2">
                    <Eye className="w-5 h-5 text-[var(--accent-text)]" />
                    <span>Крупный режим</span>
                  </span>
                  {seniorMode && <Check className="w-5 h-5 text-[var(--accent-text)]" />}
                </div>
                <p className="text-base text-[var(--text-secondary)]">
                  Увеличенные шрифты, высокие кнопки с подписями и максимальный контраст.
                </p>
                <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3 flex items-center gap-3">
                  <PillAvatar formType="capsule" colorPrimary="#F0A85B" colorSecondary="#FFFFFF" size={50} />
                  <div>
                    <p className="font-display font-bold text-base text-[var(--text-primary)]">Омепразол 20 мг</p>
                    <p className="text-sm text-[var(--text-secondary)]">1 капсула · До еды</p>
                  </div>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full min-h-[56px] rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-display font-bold text-lg inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>Далее</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] leading-tight">
                Как вы хотите начать?
              </h1>
              <p className="text-base text-[var(--text-secondary)]">
                Приложение полностью работает без интернета, помнит ваш личный профиль и помогает бережно следить за приёмами и здоровьем.
              </p>
            </div>

            <div className="space-y-3.5">
              <button
                type="button"
                onClick={() => onComplete({ seniorMode, loadDemoData: true })}
                className="w-full min-h-[64px] px-6 py-4 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-display font-bold text-lg flex items-center justify-center gap-3 transition-colors"
              >
                <Sparkles className="w-5 h-5 shrink-0" />
                <span>Загрузить примеры для знакомства</span>
              </button>

              <button
                type="button"
                onClick={() => onComplete({ seniorMode, loadDemoData: false })}
                className="w-full min-h-[56px] px-6 py-3.5 rounded-2xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-display font-bold text-base transition-colors"
              >
                Начать с чистой аптечки
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-h-[40px]"
            >
              Вернуться к выбору шрифта
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
