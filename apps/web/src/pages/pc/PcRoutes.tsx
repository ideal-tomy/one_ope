import { Route, Routes } from 'react-router-dom';
import { PcShell } from '../../components/layout/PcShell';
import { P01Import } from './P01Import';
import { P02Reconcile } from './P02Reconcile';
import { P03Ledger } from './P03Ledger';
import { P04Statements } from './P04Statements';
import { P05Invoices } from './P05Invoices';
import { P08Settings } from './P08Settings';
import { PSearch } from './PSearch';

export function PcRoutes() {
  return (
    <Routes>
      <Route element={<PcShell />}>
        <Route path="import" element={<P01Import />} />
        <Route path="search" element={<PSearch />} />
        <Route path="reconcile" element={<P02Reconcile variant="a" />} />
        <Route path="reconcile-b" element={<P02Reconcile variant="b" />} />
        <Route path="ledger" element={<P03Ledger />} />
        <Route path="statements" element={<P04Statements />} />
        <Route path="invoices" element={<P05Invoices />} />
        <Route path="settings" element={<P08Settings />} />
      </Route>
    </Routes>
  );
}