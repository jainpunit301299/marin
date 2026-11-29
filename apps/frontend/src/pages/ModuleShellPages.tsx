import { ModuleShell } from '../components/ui/ModuleShell';

export function BacktestingPage() {
  return (
    <ModuleShell
      title="Backtesting"
      category="Intelligence"
      description="Historical options strategy simulation with dynamic risk rule replay."
      plannedFeatures={[
        'Replay historical NSE/BSE F&O data against your Risk Profile constraints',
        'Broker-agnostic historical data feed abstraction',
        'Walk-forward drawdown and slippage sensitivity reports',
      ]}
      dependencies={['BrokerRegistry historical adapter capability', 'DynamicRiskEngine']}
    />
  );
}
