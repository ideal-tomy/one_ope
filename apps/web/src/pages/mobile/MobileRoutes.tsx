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
import { MAccounts } from './MAccounts';
import { MAssets } from './MAssets';
import { MBooks } from './MBooks';
import { MCalendar } from './MCalendar';
import { MClose } from './MClose';
import { MExpense } from './MExpense';
import { MGl } from './MGl';
import { MGlDetail } from './MGlDetail';
import { MInvoices } from './MInvoices';
import { MJournal } from './MJournal';
import { MOfficers } from './MOfficers';
import { MReconcile } from './MReconcile';
import { MSearch } from './MSearch';
import { MSettings } from './MSettings';
import { MStatements } from './MStatements';

export function MobileRoutes() {
  return (
    <Routes>
      <Route element={<MobileShell />}>
        <Route path="home" element={<M01Home />} />
        <Route path="pending" element={<M06Pending />} />
        <Route path="calendar" element={<MCalendar />} />
        <Route path="sales" element={<M08Sales />} />
        <Route path="done" element={<M09Done />} />
        <Route path="ledger" element={<M07Ledger />} />
        <Route path="books" element={<MBooks />} />
        <Route path="journal" element={<MJournal />} />
        <Route path="accounts" element={<MAccounts />} />
        <Route path="gl" element={<MGl />} />
        <Route path="gl/:accountId" element={<MGlDetail />} />
        <Route path="officers" element={<MOfficers />} />
        <Route path="assets" element={<MAssets />} />
        <Route path="statements" element={<MStatements />} />
        <Route path="close" element={<MClose />} />
        <Route path="search" element={<MSearch />} />
        <Route path="settings" element={<MSettings />} />
        <Route path="reconcile" element={<MReconcile />} />
        <Route path="invoices" element={<MInvoices />} />
        <Route path="expense" element={<MExpense />} />
        <Route path="capture" element={<M02Capture />} />
        <Route path="capture/preview" element={<M02CaptureConfirm />} />
        <Route path="confirm" element={<M03Register />} />
        <Route path="amount" element={<M05Amount />} />
      </Route>
    </Routes>
  );
}