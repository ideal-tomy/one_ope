import { Navigate, Route, Routes } from 'react-router-dom';
import { DemoProvider } from './lib/demoStore';
import { MobileRoutes } from './pages/mobile/MobileRoutes';
import { PcRoutes } from './pages/pc/PcRoutes';

export default function App() {
  return (
    <DemoProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/m/home" replace />} />
        <Route path="/m/*" element={<MobileRoutes />} />
        <Route path="/pc/*" element={<PcRoutes />} />
      </Routes>
    </DemoProvider>
  );
}