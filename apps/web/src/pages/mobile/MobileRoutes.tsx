import { Route, Routes } from 'react-router-dom';
import { MobileShell } from '../../components/layout/MobileShell';
import { M01Home } from './M01Home';
import { M02Capture } from './M02Capture';
import { M02CaptureConfirm } from './M02CaptureConfirm';
import { M03Register } from './M03Register';
import { M05Amount } from './M05Amount';
import { M06Pending } from './M06Pending';
import { M07Ledger } from './M07Ledger';
import { M08Sales } from './M08Sales';
import { M09Done } from './M09Done';
import { MInvoices } from './MInvoices';
import { MReconcile } from './MReconcile';
import { MSearch } from './MSearch';
import { MSettings } from './MSettings';

export function MobileRoutes() {
  return (
    <Routes>
      <Route element={<MobileShell />}>
        <Route path="home" element={<M01Home />} />
        <Route path="pending" element={<M06Pending />} />
      </Route>
      <Route element={<MobileShell backTo="/m/home" backLabel="ホーム" />}>
        <Route path="sales" element={<M08Sales />} />
        <Route path="done" element={<M09Done />} />
        <Route path="ledger" element={<M07Ledger />} />
        <Route path="search" element={<MSearch />} />
        <Route path="settings" element={<MSettings />} />
        <Route path="reconcile" element={<MReconcile />} />
        <Route path="invoices" element={<MInvoices />} />
      </Route>
      <Route element={<MobileShell hideNav withActionBar backTo="/m/home" backLabel="ホーム" />}>
        <Route path="capture" element={<M02Capture />} />
      </Route>
      <Route element={<MobileShell hideNav withActionBar backTo="/m/capture" />}>
        <Route path="capture/preview" element={<M02CaptureConfirm />} />
      </Route>
      <Route element={<MobileShell hideNav withActionBar backTo="/m/capture/preview" />}>
        <Route path="confirm" element={<M03Register />} />
      </Route>
      <Route element={<MobileShell hideNav withActionBar backTo="/m/confirm" />}>
        <Route path="amount" element={<M05Amount />} />
      </Route>
    </Routes>
  );
}
