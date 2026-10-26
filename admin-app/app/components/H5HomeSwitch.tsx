import { useSearchParams } from 'react-router-dom';

export type H5HomeView = 'workbench' | 'screen';

const OPTIONS: { value: H5HomeView; label: string }[] = [
  { value: 'workbench', label: '工作台' },
  { value: 'screen', label: '大屏' },
];

/** 首页「工作台 | 大屏」切换，挂在布局层，始终位于内容之上 */
export default function H5HomeSwitch() {
  const [params, setParams] = useSearchParams();
  const view: H5HomeView = params.get('view') === 'screen' ? 'screen' : 'workbench';

  const setView = (next: H5HomeView) => {
    if (next === view) return;
    if (next === 'workbench') {
      setParams({}, { replace: true });
    } else {
      setParams({ view: 'screen' }, { replace: true });
    }
  };

  return (
    <div className="h5-home-switch-bar">
      <div className="h5-view-tabs" role="tablist" aria-label="首页视图">
        <span
          className="h5-view-tabs__thumb"
          style={{ transform: view === 'screen' ? 'translateX(100%)' : 'translateX(0)' }}
          aria-hidden
        />
        {OPTIONS.map((opt) => {
          const active = view === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              className={`h5-view-tabs__item${active ? ' is-active' : ''}`}
              onClick={() => setView(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
