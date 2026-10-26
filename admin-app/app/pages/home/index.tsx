import { useSearchParams } from 'react-router-dom';
import Workbench from '@/pages/workbench/index';
import MobileScreen from './MobileScreen';

/** 首页内容：工作台 / 大屏（切换条在 H5Layout，位于本页之上） */
export default function H5HomePage() {
  const [params] = useSearchParams();
  const view = params.get('view') === 'screen' ? 'screen' : 'workbench';

  return (
    <div className={`h5-home h5-home--${view}`}>
      {view === 'workbench' ? <Workbench /> : <MobileScreen />}
    </div>
  );
}
