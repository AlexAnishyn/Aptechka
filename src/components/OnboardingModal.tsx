import React, { useState } from 'react';
import { ArrowRight, Check, Eye, HeartPulse, Sparkles } from 'lucide-react';
import { PillAvatar } from './PillAvatar';

interface OnboardingModalProps {
  onComplete: (options: { seniorMode: boolean; loadDemoData: boolean }) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ onComplete }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [seniorMode, setSeniorMode] = useState(false);

  return (
    <div
      className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4 sm:p-6"
      data-testid="onboarding-screen"
    >
      <div className="w-full max-w-2xl rounded-[24px] bg-white border border-[#E6E1D8] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-[#2E7D5B]">
            <HeartPulse className="w-6 h-6" />
            <span className="font-display font-extrabold text-xl text-[#1C2421]">Аптечка</span>
          </div>
          <span className="text-sm font-medium text-[#52605A] tabular-nums">Шаг {step} из 2</span>
        </div>

        {step === 1 ? (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1C2421] leading-tight">
                Выберите удобный размер интерфейса
              </h1>
              <p className="text-base text-[#52605A]">
                Размер шрифта и кнопок можно в любой момент переключить на главном экране.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setSeniorMode(false)}
                className={`text-left rounded-[20px] p-5 border-2 transition-colors space-y-3 ${
                  !seniorMode
                    ? 'border-[#2E7D5B] bg-[#F3FAF6]'
                    : 'border-[#E6E1D8] bg-[#FAF8F5] hover:border-[#2E7D5B]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-lg text-[#1C2421]">Обычный режим</span>
                  {!seniorMode && <Check className="w-5 h-5 text-[#2E7D5B]" />}
                </div>
                <p className="text-sm text-[#52605A]">
                  Спокойный читаемый размер текста, больше карточек помещается на одном экране.
                </p>
                <div className="rounded-xl bg-white border border-[#E6E1D8] p-3 flex items-center gap-3">
                  <PillAvatar formType="tablet_round" colorPrimary="#FFFFFF" hasScoreLine size={42} />
                  <div>
                    <p className="font-display font-bold text-sm text-[#1C2421]">Амлодипин 5 мг</p>
                    <p className="text-xs text-[#52605A]">1 таблетка · После завтрака</p>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSeniorMode(true)}
                className={`text-left rounded-[20px] p-5 border-2 transition-colors space-y-3 ${
                  seniorMode
                    ? 'border-[#2E7D5B] bg-[#F3FAF6]'
                    : 'border-[#E6E1D8] bg-[#FAF8F5] hover:border-[#2E7D5B]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-xl text-[#1C2421] flex items-center gap-2">
                    <Eye className="w-5 h-5 text-[#2E7D5B]" />
                    <span>Крупный режим</span>
                  </span>
                  {seniorMode && <Check className="w-5 h-5 text-[#2E7D5B]" />}
                </div>
                <p className="text-base text-[#52605A]">
                  Увеличенные шрифты, высокие кнопки с подписями и максимальный контраст.
                </p>
                <div className="rounded-xl bg-white border border-[#E6E1D8] p-3 flex items-center gap-3">
                  <PillAvatar formType="capsule" colorPrimary="#F0A85B" colorSecondary="#FFFFFF" size={50} />
                  <div>
                    <p className="font-display font-bold text-base text-[#1C2421]">Омепразол 20 мг</p>
                    <p className="text-sm text-[#52605A]">1 капсула · До еды</p>
                  </div>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full min-h-[56px] rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-display font-bold text-lg inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>Далее</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1C2421] leading-tight">
                Как вы хотите начать?
              </h1>
              <p className="text-base text-[#52605A]">
                Приложение полностью работает без интернета. Можно сразу загрузить готовые примеры, чтобы увидеть расписание, таблетки, рецепты и дневник в действии.
              </p>
            </div>

            <div className="space-y-3.5">
              <button
                type="button"
                onClick={() => onComplete({ seniorMode, loadDemoData: true })}
                className="w-full min-h-[64px] px-6 py-4 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-display font-bold text-lg flex items-center justify-center gap-3 transition-colors"
              >
                <Sparkles className="w-5 h-5 shrink-0" />
                <span>Загрузить примеры для знакомства</span>
              </button>

              <button
                type="button"
                onClick={() => onComplete({ seniorMode, loadDemoData: false })}
                className="w-full min-h-[56px] px-6 py-3.5 rounded-2xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-[#1C2421] font-display font-bold text-base transition-colors"
              >
                Начать с чистой аптечки
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-sm font-semibold text-[#52605A] hover:text-[#1C2421] min-h-[40px]"
            >
              Вернуться к выбору шрифта
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
