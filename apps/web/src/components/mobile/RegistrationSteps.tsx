const STEPS = ['撮影', '原本', '内容', '完了'] as const;

export function RegistrationSteps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="reg-steps" aria-label="登録の進み方">
      {STEPS.map((label, index) => {
        const stepNo = index + 1;
        const state =
          stepNo < current ? 'done' : stepNo === current ? 'current' : 'upcoming';
        return (
          <li key={label} className={`reg-step reg-step-${state}`}>
            <span className="reg-step-no">{stepNo}</span>
            <span className="reg-step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}