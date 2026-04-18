import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useLocation } from "react-router";
import { useI18n } from "../../i18n/useI18n";
import { ChevronRight } from "lucide-react";

interface OnboardingProps {
  onComplete: () => void;
}

interface TourStep {
  selector: string;
  page: string;
  titleKey: string;
  descKey: string;
  /** If true, no spotlight — centered card */
  centered?: boolean;
  /** Padding around the spotlight rect */
  padding?: number;
  /** Preferred tooltip position */
  tooltipPosition?: "top" | "bottom" | "left" | "right" | "auto";
  /** For sidebar steps that need sidebar open */
  openSidebar?: boolean;
}

const STEPS: TourStep[] = [
  {
    selector: "[data-tour=\"board-columns\"]",
    page: "/",
    titleKey: "onboarding.step1_title",
    descKey: "onboarding.step1_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"board-fab\"]",
    page: "/",
    titleKey: "onboarding.step2_title",
    descKey: "onboarding.step2_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"board-filters\"]",
    page: "/",
    titleKey: "onboarding.step3_title",
    descKey: "onboarding.step3_desc",
    padding: 6,
  },
  {
    selector: "[data-tour=\"page-content\"]",
    page: "/list",
    titleKey: "onboarding.step4_title",
    descKey: "onboarding.step4_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"page-content\"]",
    page: "/calendar",
    titleKey: "onboarding.step5_title",
    descKey: "onboarding.step5_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"page-content\"]",
    page: "/analytics",
    titleKey: "onboarding.step6_title",
    descKey: "onboarding.step6_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"page-content\"]",
    page: "/settings",
    titleKey: "onboarding.step7_title",
    descKey: "onboarding.step7_desc",
    padding: 8,
  },
  {
    selector: "[data-tour=\"settings-team\"]",
    page: "/settings",
    titleKey: "onboarding.step8_title",
    descKey: "onboarding.step8_desc",
    padding: 6,
  },
  {
    selector: "[data-tour=\"workspace-tree\"]",
    page: "/",
    titleKey: "onboarding.step9_title",
    descKey: "onboarding.step9_desc",
    padding: 6,
    openSidebar: true,
  },
  {
    selector: "",
    page: "/",
    titleKey: "onboarding.step10_title",
    descKey: "onboarding.step10_desc",
    centered: true,
  },
];

const TOTAL_STEPS = STEPS.length;



export default function Onboarding({ onComplete }: OnboardingProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const rafRef = useRef<number>(0);

  const currentStep = STEPS[step];


  const finish = useCallback(async () => {
    try {
      const { completeOnboarding } = await import("../../api");
      await completeOnboarding();
    } catch {
      // proceed even if API fails
    }
    onComplete();
  }, [onComplete]);

  // Navigate to the page required by current step
  useEffect(() => {
    const targetPage = currentStep.page;
    const currentPath = location.pathname.replace(/\/taskflow/, "") || "/";
    if (currentPath !== targetPage) {
      navigate(targetPage);
    }
  }, [step]);

  // Find the target element and get its rect
  useEffect(() => {
    setReady(false);
    setRect(null);

    if (currentStep.centered) {
      const timer = setTimeout(() => setReady(true), 300);
      return () => clearTimeout(timer);
    }

    let attempts = 0;
    const maxAttempts = 30;

    const findElement = () => {
      const el = document.querySelector(currentStep.selector);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setRect(r);
          setReady(true);
          return;
        }
      }
      attempts++;
      if (attempts < maxAttempts) {
        rafRef.current = requestAnimationFrame(() => {
          setTimeout(findElement, 100);
        });
      } else {
        setReady(true);
      }
    };

    const timer = setTimeout(findElement, 200);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(rafRef.current);
    };
  }, [step, currentStep.selector, currentStep.centered]);

  // Recalculate rect on resize
  useEffect(() => {
    if (currentStep.centered || !ready) return;
    const handleResize = () => {
      const el = document.querySelector(currentStep.selector);
      if (el) {
        setRect(el.getBoundingClientRect());
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [step, ready, currentStep.selector, currentStep.centered]);

  const next = () => {
    if (step < TOTAL_STEPS - 1) setStep(step + 1);
    else finish();
  };

  const skip = () => {
    finish();
  };

  const padding = currentStep.padding || 8;
  const isLast = step === TOTAL_STEPS - 1;
  const isCentered = currentStep.centered || !rect;

  // Calculate spotlight position
  const spotlightStyle = rect
    ? {
        top: rect.top - padding,
        left: rect.left - padding,
        width: rect.width + padding * 2,
        height: rect.height + padding * 2,
      }
    : null;

  // Calculate tooltip position
  const getTooltipStyle = (): React.CSSProperties => {
    const vw = window.innerWidth;
    const isDesktop = vw >= 1024;
    const sidebarWidth = isDesktop ? 240 : 0;
    const contentWidth = vw - sidebarWidth;

    // Step 3 (filters) — position tooltip below the filter bar
    if (step === 2 && rect) {
      return {
        position: "fixed",
        top: rect.bottom + 20,
        left: sidebarWidth + (contentWidth / 2) - 160,
        width: 320,
        maxWidth: "calc(100vw - 32px)",
        zIndex: 10001,
      };
    }

    return {
      position: "fixed",
      bottom: 40,
      left: sidebarWidth + (contentWidth / 2) - 160,
      width: 320,
      maxWidth: "calc(100vw - 32px)",
      zIndex: 10001,
    };
  };


  if (!ready) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          background: "rgba(0, 0, 0, 0.75)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            border: "3px solid rgba(100,94,251,0.2)",
            borderTopColor: "#a7a5ff",
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "none",
      }}
    >
      {/* Backdrop with spotlight hole */}
      {spotlightStyle && !isCentered ? (
        <div
          style={{
            position: "fixed",
            top: spotlightStyle.top,
            left: spotlightStyle.left,
            width: spotlightStyle.width,
            height: spotlightStyle.height,
            borderRadius: 12,
            boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.75)",
            zIndex: 9999,
            transition: "all 0.3s ease",
            pointerEvents: "none",
          }}
        />
      ) : (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.75)",
            zIndex: 9999,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Click blocker on backdrop */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 10000,
          pointerEvents: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      />

      {/* Tooltip card */}
      <div
        style={{
          ...getTooltipStyle(),
          zIndex: 10001,
          pointerEvents: "auto",
          fontFamily: "Manrope, sans-serif",
        }}
      >
        <div
          style={{
            background: "rgba(15, 22, 40, 0.97)",
            border: "1px solid rgba(167, 165, 255, 0.2)",
            borderRadius: 16,
            padding: "20px 20px 16px",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.6)",
          }}
        >
          {/* Step counter + skip */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: "rgba(163, 170, 196, 0.5)",
                letterSpacing: "0.5px",
              }}
            >
              {step + 1} / {TOTAL_STEPS}
            </span>
            {!isLast && (
              <button
                onClick={skip}
                style={{
                  background: "none",
                  border: "none",
                  color: "rgba(163, 170, 196, 0.4)",
                  fontSize: 12,
                  cursor: "pointer",
                  padding: "4px 0",
                  fontFamily: "Manrope, sans-serif",
                }}
              >
                {t("onboarding.skip")}
              </button>
            )}
          </div>

          {/* Last step emoji */}
          {isLast && (
            <div style={{ textAlign: "center", fontSize: 48, marginBottom: 8 }}>
              🎉
            </div>
          )}

          {/* Title */}
          <h3
            style={{
              color: "#dee5ff",
              fontSize: 18,
              fontWeight: 700,
              margin: "0 0 8px",
              lineHeight: 1.3,
              textAlign: isCentered ? "center" : "left",
            }}
          >
            {t(currentStep.titleKey)}
          </h3>

          {/* Description */}
          <p
            style={{
              color: "rgba(163, 170, 196, 0.75)",
              fontSize: 13,
              lineHeight: 1.5,
              margin: "0 0 4px",
              textAlign: isCentered ? "center" : "left",
            }}
          >
            {t(currentStep.descKey)}
          </p>

          {/* Progress bar */}
          <div
            style={{
              height: 3,
              borderRadius: 2,
              background: "rgba(100, 94, 251, 0.15)",
              marginTop: 12,
              marginBottom: 14,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${((step + 1) / TOTAL_STEPS) * 100}%`,
                borderRadius: 2,
                background: "linear-gradient(to right, #a7a5ff, #645efb)",
                transition: "width 0.3s ease",
              }}
            />
          </div>

          {/* Action button */}
          <button
            onClick={isLast ? finish : next}
            style={{
              width: "100%",
              padding: "12px 0",
              border: "none",
              borderRadius: 12,
              background: "linear-gradient(135deg, #a7a5ff, #645efb)",
              color: "#fff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "Manrope, sans-serif",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            {isLast ? t("onboarding.start") : t("onboarding.next")}
            {!isLast && <ChevronRight size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
