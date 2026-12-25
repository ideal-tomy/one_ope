import { useDemo } from '../lib/demoStore';

export function ScenarioPanel() {
  const { state, setScenario, resetDemo } = useDemo();
  const { scenarios } = state;

  return (
    <section className="scenario-panel" aria-label="工程00検証用">
      <h2 className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>
        工程00の検証切替（本番非表示想定）
      </h2>
      <div className="stack-8">
        <label>
          <input
            type="checkbox"
            checked={scenarios.networkFailure}
            onChange={(e) => setScenario({ networkFailure: e.target.checked })}
          />
          通信失敗を表示する
        </label>
        <label>
          <input
            type="checkbox"
            checked={scenarios.emptyHome}
            onChange={(e) => setScenario({ emptyHome: e.target.checked })}
          />
          ホームを空に近い状態にする
        </label>
        <label>
          <input
            type="checkbox"
            checked={scenarios.longVendorName}
            onChange={(e) => setScenario({ longVendorName: e.target.checked })}
          />
          取引先名を長くする
        </label>
        <label>
          <input
            type="checkbox"
            checked={scenarios.showKeyboardOnM05}
            onChange={(e) => setScenario({ showKeyboardOnM05: e.target.checked })}
          />
          M05でキーボード表示を想定する
        </label>
        <button type="button" className="btn btn-secondary" onClick={resetDemo}>
          デモ状態を初期化
        </button>
      </div>
    </section>
  );
}