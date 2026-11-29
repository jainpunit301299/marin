import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { TerminalLayout } from './components/layout/TerminalLayout';
import { ToastContainer } from './components/ui/Toast';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TradingPlansPage } from './pages/TradingPlansPage';
import { TradeEntryPage } from './pages/TradeEntryPage';
import { PositionsPage } from './pages/PositionsPage';
import { RiskManagerPage } from './pages/RiskManagerPage';
import { ProfitProtectionPage } from './pages/ProfitProtectionPage';
import { JournalPage } from './pages/JournalPage';
import { AiCoachPage } from './pages/AiCoachPage';
import { BrokerConnectionsPage } from './pages/BrokerConnectionsPage';
import { AiProviderSettingsPage } from './pages/AiProviderSettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { TradingDnaPage } from './pages/TradingDnaPage';
import { BacktestingPage } from './pages/ModuleShellPages';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <TerminalLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="trading-plans" element={<TradingPlansPage />} />
        <Route path="trade-entry" element={<TradeEntryPage />} />
        <Route path="positions" element={<PositionsPage />} />
        <Route path="risk-manager" element={<RiskManagerPage />} />
        <Route path="profit-protection" element={<ProfitProtectionPage />} />
        <Route path="journal" element={<JournalPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="trading-dna" element={<TradingDnaPage />} />
        <Route path="ai-coach" element={<AiCoachPage />} />
        <Route path="backtesting" element={<BacktestingPage />} />
        <Route path="settings/brokers" element={<BrokerConnectionsPage />} />
        <Route path="settings/ai-providers" element={<AiProviderSettingsPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <NotificationProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
          <ToastContainer />
        </BrowserRouter>
      </AuthProvider>
    </NotificationProvider>
  );
}
