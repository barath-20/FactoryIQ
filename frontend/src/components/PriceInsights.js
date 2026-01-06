import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from "recharts";
import {
  FaArrowTrendUp,
  FaArrowTrendDown,
  FaDollarSign,
  FaIndustry,
  FaGear,
  FaChartLine,
} from "react-icons/fa6";
import config from '../config';

const PriceInsights = () => {
  // Controls mapped to backend
  const [horizon, setHorizon] = useState(18);
  const [safetyStock, setSafetyStock] = useState(0.12);
  const [useProphetPrice] = useState(true);
  const [demandModel, setDemandModel] = useState("Blend"); // XGBoost | Prophet | Blend
  const [blendAlpha, setBlendAlpha] = useState(0.6);
  const [useMultivariate, setUseMultivariate] = useState(false);
  const [modelType, setModelType] = useState("xgboost");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);

  // Data from backend
  const [pricePreview, setPricePreview] = useState([]);
  const [demandForecast, setDemandForecast] = useState([]);
  const [recTable, setRecTable] = useState([]);
  const [recCsv, setRecCsv] = useState(null);
  const [priceHtml, setPriceHtml] = useState(null);
  const [demandHtml, setDemandHtml] = useState(null);
  const [multivariateData, setMultivariateData] = useState(null);
  const [multivariateHtml, setMultivariateHtml] = useState(null);

  // Dynamic KPI cards based on real forecast data
  const calculateKPIs = () => {
    const avgPrice = pricePreview.length > 0 ?
      pricePreview.reduce((sum, item) => sum + (item.price || 0), 0) / pricePreview.length : 0;

    const avgDemand = demandForecast.length > 0 ?
      demandForecast.reduce((sum, item) => sum + (item.demand_pred || 0), 0) / demandForecast.length : 0;

    const productionCost = avgPrice * 2.5; // Estimated production cost multiplier
    const costPerUnit = avgDemand > 0 ? productionCost / avgDemand : 0;

    return [
      {
        title: "Avg Forecast Price",
        value: `$${avgPrice.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
        change: pricePreview.length > 1 ?
          ((pricePreview[pricePreview.length - 1]?.price || 0) - (pricePreview[0]?.price || 0)) / (pricePreview[0]?.price || 1) * 100 : 0,
        icon: FaDollarSign,
        colorClass: "text-cyan-400 bg-cyan-400/20",
      },
      {
        title: "Avg Demand Forecast",
        value: `${avgDemand.toLocaleString(undefined, { maximumFractionDigits: 0 })} units`,
        change: demandForecast.length > 1 ?
          ((demandForecast[demandForecast.length - 1]?.demand_pred || 0) - (demandForecast[0]?.demand_pred || 0)) / (demandForecast[0]?.demand_pred || 1) * 100 : 0,
        icon: FaIndustry,
        colorClass: "text-green-400 bg-green-400/20",
      },
      {
        title: "Forecast Horizon",
        value: `${horizon} months`,
        change: 0,
        icon: FaChartLine,
        colorClass: "text-purple-400 bg-purple-400/20",
      },
      {
        title: "Recommendations",
        value: `${recTable.length} items`,
        change: recTable.filter(r => r.status === 'Increase').length - recTable.filter(r => r.status === 'Reduce').length,
        icon: FaGear,
        colorClass: "text-yellow-400 bg-yellow-400/20",
      },
    ];
  };

  const kpiCards = calculateKPIs();

  const runForecasts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      let endpoint = `${config.API_URL}/price/run`;
      let requestBody = {
        forecast_horizon: horizon,
        safety_stock: safetyStock,
        use_prophet_for_price: useProphetPrice,
        demand_model: demandModel,
        blend_alpha: blendAlpha
      };

      // Use multivariate endpoint if enabled
      if (useMultivariate) {
        endpoint = `${config.API_URL}/price/multivariate`;
        requestBody = {
          forecast_horizon: horizon,
          model_type: modelType,
          safety_stock: safetyStock
        };
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      const data = await resp.json();
      console.log('🔍 Backend Response:', data); // Debug log

      if (!resp.ok) {
        const errorMsg = data?.error || `Request failed with status ${resp.status}`;
        throw new Error(errorMsg);
      }

      if (useMultivariate) {
        // Handle multivariate response
        setPricePreview(data.historical_data || []);
        setDemandForecast(data.forecasts?.demand || []);
        setRecTable(data.recommendations?.table || []);
        setRecCsv(data.recommendations?.csv || null);
        setMultivariateData(data.forecasts?.all_variables || []);
        setMultivariateHtml(data.visualizations?.main || null);
        setPriceHtml(null);
        setDemandHtml(null);
        setWarnings([]);
      } else {
        // Handle standard response
        console.log('📊 Setting data:', {
          pricePreview: data.data_preview?.length || 0,
          demandForecast: data.demand?.forecast?.length || 0,
          recTable: data.recommendations?.table?.length || 0,
          warnings: data.warnings?.length || 0
        });

        setPricePreview(data.data_preview || []);
        setDemandForecast(data.demand?.forecast || []);
        setRecTable(data.recommendations?.table || []);
        setRecCsv(data.recommendations?.csv || null);
        setPriceHtml(data.price?.html || null);
        setDemandHtml(data.demand?.html || null);
        setMultivariateData(null);
        setMultivariateHtml(null);
        setWarnings(data.warnings || []);

        // Force UI update
        console.log('✅ Data successfully set:', {
          pricePreview: data.data_preview?.length,
          demandForecast: data.demand?.forecast?.length,
          recTable: data.recommendations?.table?.length
        });
      }
    } catch (e) {
      console.error('❌ API Error:', e);
      setError(e.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    runForecasts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recharts series for production cost preview (approximate from preview)
  const productionCostData = pricePreview.map((r) => ({
    date: r.ds,
    rawMaterials: Math.max(0, (r.price || 0) * 2.1),
    labor: Math.max(0, (r.price || 0) * 1.5),
    overhead: Math.max(0, (r.price || 0) * 0.8),
  }));

  // Dynamic cost breakdown based on forecast data
  const calculateCostBreakdown = () => {
    const totalCost = productionCostData.reduce((sum, item) =>
      sum + (item.rawMaterials || 0) + (item.labor || 0) + (item.overhead || 0), 0);

    if (totalCost === 0) {
      return [
        { name: "Raw Materials", value: 47, color: "#00f5ff" },
        { name: "Labor", value: 33, color: "#00ff88" },
        { name: "Overhead", value: 20, color: "#ff6b6b" },
      ];
    }

    const rawMaterialsTotal = productionCostData.reduce((sum, item) => sum + (item.rawMaterials || 0), 0);
    const laborTotal = productionCostData.reduce((sum, item) => sum + (item.labor || 0), 0);
    const overheadTotal = productionCostData.reduce((sum, item) => sum + (item.overhead || 0), 0);

    return [
      { name: "Raw Materials", value: Math.round((rawMaterialsTotal / totalCost) * 100), color: "#00f5ff" },
      { name: "Labor", value: Math.round((laborTotal / totalCost) * 100), color: "#00ff88" },
      { name: "Overhead", value: Math.round((overheadTotal / totalCost) * 100), color: "#ff6b6b" },
    ];
  };

  const costBreakdown = calculateCostBreakdown();

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      {(error || (warnings && warnings.length > 0)) && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-lg text-sm">
          {error || warnings.join(' | ')}
        </div>
      )}
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-4xl font-orbitron font-bold text-cyan-400 animate-glow">
              Manufacturing Analytics & Insights
            </h1>
            <div className={`px-3 py-1 rounded-full text-xs font-medium ${useMultivariate ?
              'bg-purple-500/20 text-purple-400 border border-purple-500/30' :
              'bg-blue-500/20 text-blue-400 border border-blue-500/30'
              }`}>
              {useMultivariate ? 'Multi-Variate Mode' : 'Standard Mode'}
            </div>
          </div>
          <p className="text-gray-400">
            {useMultivariate ?
              'Advanced multi-variable forecasting with cross-correlation analysis' :
              'Real-time cost analysis and production optimization'
            }
          </p>
        </div>
        {/* empty right side; controls moved to dedicated panel below */}
      </div>



      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {kpiCards.map((kpi, index) => (
          <motion.div
            key={kpi.title}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.1 }}
            className="glass-morphism rounded-xl p-6 border border-cyan-400/30 hover:border-cyan-400/60 transition-all duration-300"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={`p-3 rounded-lg ${kpi.colorClass}`}>
                <kpi.icon className="text-xl" />
              </div>
              <div className={`flex items-center space-x-1 ${kpi.change >= 0 ? "text-green-400" : "text-red-500"}`}>
                {kpi.change >= 0 ? <FaArrowTrendUp /> : <FaArrowTrendDown />}
                <span className="text-sm font-medium">{Math.abs(kpi.change)}%</span>
              </div>
            </div>
            <h3 className="text-gray-400 text-sm mb-1">{kpi.title}</h3>
            <p className="text-2xl font-bold text-white">{kpi.value}</p>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      {!useMultivariate && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Production Cost Trend */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
          >
            <h3 className="text-xl font-semibold text-cyan-400 mb-4">Material Price Breakdown (proxy)</h3>
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={productionCostData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1a1a2e" />
                <XAxis dataKey="date" stroke="#666" />
                <YAxis stroke="#666" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(26, 26, 46, 0.9)",
                    border: "1px solid #00f5ff",
                    borderRadius: "8px",
                  }}
                />
                <Legend />
                <Area type="monotone" dataKey="rawMaterials" stackId="1" stroke="#00f5ff" fill="#00f5ff" fillOpacity={0.6} />
                <Area type="monotone" dataKey="labor" stackId="1" stroke="#00ff88" fill="#00ff88" fillOpacity={0.6} />
                <Area type="monotone" dataKey="overhead" stackId="1" stroke="#ff6b6b" fill="#ff6b6b" fillOpacity={0.6} />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>

          {/* Cost Distribution */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 }}
            className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
          >
            <h3 className="text-xl font-semibold text-cyan-400 mb-4">Cost Distribution</h3>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={costBreakdown}
                  cx="50%"
                  cy="50%"
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="value"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                >
                  {costBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(26, 26, 46, 0.9)",
                    border: "1px solid #00f5ff",
                    borderRadius: "8px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </motion.div>
        </div>
      )}

      {/* Prominent Controls Panel (moved below charts) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="glass-morphism rounded-xl p-5 mb-6 border border-cyan-400/40 shadow-lg shadow-cyan-400/10"
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-2xl font-semibold text-cyan-400">Forecast Controls</h2>
          <button onClick={runForecasts} disabled={isLoading}
            className="px-5 py-2.5 bg-cyan-400 text-gray-900 font-semibold rounded-lg shadow-md hover:bg-cyan-300 disabled:opacity-60">
            {isLoading ? 'Running…' : 'Run forecasts'}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Horizon (months)</label>
            <input type="number" min={3} max={36} value={horizon}
              onChange={(e) => setHorizon(parseInt(e.target.value || 18))}
              className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Safety stock rate</label>
            <input type="number" step={0.01} min={0} max={0.5} value={safetyStock}
              onChange={(e) => setSafetyStock(parseFloat(e.target.value || 0.12))}
              className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Forecasting Mode</label>
            <select value={useMultivariate ? "multivariate" : "standard"}
              onChange={(e) => setUseMultivariate(e.target.value === "multivariate")}
              className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg">
              <option value="standard">Standard (Demand Only)</option>
              <option value="multivariate">Multi-Variate (All Variables)</option>
            </select>
          </div>
          {useMultivariate ? (
            <div>
              <label className="block text-xs text-gray-400 mb-1">Model Type</label>
              <select value={modelType} onChange={(e) => setModelType(e.target.value)}
                className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg">
                <option value="xgboost">XGBoost</option>
                <option value="random_forest">Random Forest</option>
              </select>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Demand model</label>
                <select value={demandModel} onChange={(e) => setDemandModel(e.target.value)}
                  className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg">
                  <option value="XGBoost">XGBoost</option>
                  <option value="Prophet">Prophet</option>
                  <option value="Blend">Blend (XGBoost + Prophet)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Blend alpha (XGBoost weight)</label>
                <input type="number" step={0.05} min={0} max={1} value={blendAlpha}
                  onChange={(e) => setBlendAlpha(parseFloat(e.target.value || 0.6))}
                  className="w-full bg-gray-800 border border-cyan-400/50 text-white px-3 py-2 rounded-lg" />
              </div>
            </>
          )}
          <div className="flex items-end">
            <div className="text-xs text-gray-400">
              {useMultivariate ?
                "Multi-variate mode predicts demand, price, inventory, lead time & seasonality together." :
                "Standard mode focuses on demand forecasting with optional price analysis."
              }
            </div>
          </div>
        </div>
      </motion.div>

      {/* Historical Data Preview */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-semibold text-cyan-400">
            {useMultivariate ? 'Multi-Variate Historical Data (last 12 rows)' : 'Material Price Preview (last 12 rows)'}
          </h3>
          {useMultivariate && (
            <span className="text-xs text-gray-400">
              Key variables • Full details in results table below
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-gray-300">
                <th className="px-3 py-2 text-left">Date</th>
                {useMultivariate ? (
                  <>
                    <th className="px-3 py-2 text-left">Demand</th>
                    <th className="px-3 py-2 text-left">Price</th>
                    <th className="px-3 py-2 text-left">Seasonality</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-2 text-left">Price</th>
                    <th className="px-3 py-2 text-left">MA 3</th>
                    <th className="px-3 py-2 text-left">MA 6</th>
                    <th className="px-3 py-2 text-left">Spike</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {useMultivariate ? (
                // Multi-variate data display (key variables only)
                (pricePreview.slice(-12) || []).map((r, idx) => (
                  <tr key={idx} className="border-t border-gray-700">
                    <td className="px-3 py-2 text-gray-300">{r.ds}</td>
                    <td className="px-3 py-2 text-white">{r.demand || '—'}</td>
                    <td className="px-3 py-2 text-white">${r.price?.toFixed ? r.price.toFixed(2) : (r.price || '—')}</td>
                    <td className="px-3 py-2 text-white">{r.seasonality_factor?.toFixed ? r.seasonality_factor.toFixed(2) : (r.seasonality_factor || '—')}</td>
                  </tr>
                ))
              ) : (
                // Standard price analysis display
                (pricePreview.slice(-12) || []).map((r, idx) => (
                  <tr key={idx} className="border-t border-gray-700">
                    <td className="px-3 py-2 text-gray-300">{r.ds}</td>
                    <td className="px-3 py-2 text-white">{r.price?.toFixed ? r.price.toFixed(2) : r.price}</td>
                    <td className="px-3 py-2 text-gray-300">{r.ma_3?.toFixed ? r.ma_3.toFixed(2) : r.ma_3}</td>
                    <td className="px-3 py-2 text-gray-300">{r.ma_6?.toFixed ? r.ma_6.toFixed(2) : r.ma_6}</td>
                    <td className="px-3 py-2">{r.spike ? <span className="text-red-400 font-medium">Yes</span> : <span className="text-gray-400">No</span>}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Multi-Variate Dashboard */}
      {multivariateHtml && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="glass-morphism rounded-xl p-6 border border-cyan-400/30 mb-6"
        >
          <h3 className="text-xl font-semibold text-cyan-400 mb-4">Multi-Variate Forecasting Dashboard</h3>
          <div className="w-full h-[600px] rounded-lg overflow-hidden border border-cyan-400/20">
            <iframe
              src={`${config.API_URL}${multivariateHtml}`}
              className="w-full h-full"
              title="Multi-Variate Forecasting Dashboard"
              style={{ border: 'none' }}
            />
          </div>
        </motion.div>
      )}

      {/* Multi-Variate Summary Cards */}
      {multivariateData && multivariateData.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="glass-morphism rounded-xl p-6 border border-cyan-400/30 mb-6"
        >
          <h3 className="text-xl font-semibold text-cyan-400 mb-4">Multi-Variate Forecast Summary</h3>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {/* Demand Summary */}
            <div className="text-center p-4 bg-blue-500/10 rounded-lg border border-blue-500/30">
              <div className="text-2xl font-bold text-blue-400">
                {multivariateData[0]?.demand ? Math.round(multivariateData[0].demand) : '—'}
              </div>
              <div className="text-xs text-gray-400">Next Month Demand</div>
            </div>

            {/* Price Summary */}
            <div className="text-center p-4 bg-green-500/10 rounded-lg border border-green-500/30">
              <div className="text-2xl font-bold text-green-400">
                ${multivariateData[0]?.price ? Math.round(multivariateData[0].price) : '—'}
              </div>
              <div className="text-xs text-gray-400">Next Month Price</div>
            </div>

            {/* Inventory Summary */}
            <div className="text-center p-4 bg-orange-500/10 rounded-lg border border-orange-500/30">
              <div className="text-2xl font-bold text-orange-400">
                {multivariateData[0]?.inventory_level ? Math.round(multivariateData[0].inventory_level) : '—'}
              </div>
              <div className="text-xs text-gray-400">Inventory Level</div>
            </div>

            {/* Lead Time Summary */}
            <div className="text-center p-4 bg-red-500/10 rounded-lg border border-red-500/30">
              <div className="text-2xl font-bold text-red-400">
                {multivariateData[0]?.lead_time ? multivariateData[0].lead_time.toFixed(1) : '—'}
              </div>
              <div className="text-xs text-gray-400">Lead Time (days)</div>
            </div>

            {/* Seasonality Summary */}
            <div className="text-center p-4 bg-purple-500/10 rounded-lg border border-purple-500/30">
              <div className="text-2xl font-bold text-purple-400">
                {multivariateData[0]?.seasonality_factor ? multivariateData[0].seasonality_factor.toFixed(2) : '—'}
              </div>
              <div className="text-xs text-gray-400">Seasonality Factor</div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Interactive Charts */}
      {(demandHtml || priceHtml) && (
        <div className={`grid gap-6 ${demandHtml && priceHtml ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
          {/* Interactive Demand Forecast */}
          {demandHtml && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
            >
              <h3 className="text-xl font-semibold text-cyan-400 mb-4">Interactive Demand Forecast</h3>
              <div className="w-full h-96 rounded-lg overflow-hidden border border-cyan-400/20">
                <iframe
                  src={`${config.API_URL}${demandHtml}`}
                  className="w-full h-full"
                  title="Demand Forecast Chart"
                  style={{ border: 'none' }}
                />
              </div>
            </motion.div>
          )}

          {/* Interactive Price Forecast */}
          {priceHtml && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
            >
              <h3 className="text-xl font-semibold text-cyan-400 mb-4">Interactive Price Forecast</h3>
              <div className="w-full h-96 rounded-lg overflow-hidden border border-cyan-400/20">
                <iframe
                  src={`${config.API_URL}${priceHtml}`}
                  className="w-full h-full"
                  title="Price Forecast Chart"
                  style={{ border: 'none' }}
                />
              </div>
            </motion.div>
          )}
        </div>
      )}

      {/* Model Performance Metrics */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="glass-morphism rounded-xl p-4 border border-cyan-400/30 mb-6"
      >
        <h3 className="text-lg font-semibold text-cyan-400 mb-3">
          {useMultivariate ? 'Multi-Variate Model Performance' : 'Model Performance Summary'}
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-white">
              {(multivariateData && multivariateData.length > 0) ? multivariateData.length :
                (demandForecast && demandForecast.length > 0) ? demandForecast.length : '—'}
            </div>
            <div className="text-xs text-gray-400">Forecast Points</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-white">
              {useMultivariate ?
                (multivariateData && multivariateData.length > 0 ?
                  Math.round(multivariateData.reduce((sum, item) => sum + (item.demand || 0), 0) / multivariateData.length) : '—') :
                (demandForecast && demandForecast.length > 0 ?
                  Math.round(demandForecast.reduce((sum, item) => sum + (item.demand_pred || 0), 0) / demandForecast.length) : '—')
              }
            </div>
            <div className="text-xs text-gray-400">Avg Demand</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-white">
              {recTable && recTable.length > 0 ?
                recTable.filter(r => r.status === 'Increase').length : '—'}
            </div>
            <div className="text-xs text-gray-400">Increase Signals</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-white">
              {useMultivariate ?
                (multivariateData && multivariateData.length > 0 ? Object.keys(multivariateData[0] || {}).length - 1 : '—') :
                (recTable && recTable.length > 0 ?
                  recTable.filter(r => r.status === 'Reduce').length : '—')
              }
            </div>
            <div className="text-xs text-gray-400">
              {useMultivariate ? 'Variables Forecasted' : 'Reduce Signals'}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Procurement Recommendations - Full Width */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="glass-morphism rounded-xl p-6 border border-cyan-400/30"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6">
          <div>
            <h3 className="text-xl font-semibold text-cyan-400 mb-2">
              {useMultivariate ? 'Multi-Variate Forecast Results & Recommendations' : 'Procurement Recommendations'}
            </h3>
            <p className="text-sm text-gray-400">
              {useMultivariate ?
                'Multi-variate AI planning considering demand, price, inventory, lead time & seasonality factors' :
                'AI-driven production planning with safety stock adjustments vs current production levels'
              }
            </p>
          </div>
          {recCsv && (
            <div className="mt-3 sm:mt-0">
              <a
                className="inline-flex items-center px-4 py-2 bg-cyan-400/20 border border-cyan-400/50 rounded-lg text-cyan-400 hover:bg-cyan-400/30 transition-colors text-sm font-medium"
                href={`${config.API_URL}${recCsv}`}
                target="_blank"
                rel="noreferrer"
              >
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Download CSV
              </a>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-gray-300 border-b border-gray-700">
                <th className="px-4 py-3 text-left font-medium">Date</th>
                {useMultivariate ? (
                  <>
                    <th className="px-4 py-3 text-left font-medium text-blue-400">Demand</th>
                    <th className="px-4 py-3 text-left font-medium text-green-400">Price ($)</th>
                    <th className="px-4 py-3 text-left font-medium text-orange-400">Inventory</th>
                    <th className="px-4 py-3 text-left font-medium text-red-400">Lead Time</th>
                    <th className="px-4 py-3 text-left font-medium text-purple-400">Seasonality</th>
                    <th className="px-4 py-3 text-left font-medium text-cyan-400">Recommended Prod.</th>
                    <th className="px-4 py-3 text-left font-medium text-cyan-400">Action</th>
                    <th className="px-4 py-3 text-left font-medium text-cyan-400">Confidence</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3 text-left font-medium">Demand Forecast</th>
                    <th className="px-4 py-3 text-left font-medium">Recommended Production</th>
                    <th className="px-4 py-3 text-left font-medium">Action Required</th>
                    <th className="px-4 py-3 text-left font-medium">Change from Current</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {useMultivariate ? (
                // Multi-variate mode: show all forecasted variables
                (multivariateData || []).map((r, idx) => {
                  // Find corresponding recommendation data
                  const recData = (recTable || []).find(rec => rec.ds === r.ds) || {};

                  return (
                    <tr key={idx} className="border-b border-gray-800 hover:bg-gray-800/30 transition-colors">
                      <td className="px-4 py-3 text-gray-300 font-mono">{r.ds}</td>
                      <td className="px-4 py-3 text-blue-400 font-semibold">
                        {r.demand ? Math.round(r.demand).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-green-400 font-semibold">
                        ${r.price ? Math.round(r.price).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-orange-400 font-semibold">
                        {r.inventory_level ? Math.round(r.inventory_level).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-red-400 font-semibold">
                        {r.lead_time ? r.lead_time.toFixed(1) : '—'} days
                      </td>
                      <td className="px-4 py-3 text-purple-400 font-semibold">
                        {r.seasonality_factor ? r.seasonality_factor.toFixed(2) : '—'}x
                      </td>
                      <td className="px-4 py-3 text-white font-semibold">
                        {recData.recommended_production ? Math.round(recData.recommended_production).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {recData.status === 'Increase' && (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
                            ↗ Increase
                          </span>
                        )}
                        {recData.status === 'Reduce' && (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-500/20 text-red-400 border border-red-500/30">
                            ↘ Reduce
                          </span>
                        )}
                        {recData.status === 'Maintain' && (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-yellow-500/20 text-yellow-400 border border-yellow-500/30">
                            → Maintain
                          </span>
                        )}
                        {!recData.status && (
                          <span className="text-gray-400 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${recData.confidence >= 0.9 ? 'bg-green-500/20 text-green-400' :
                          recData.confidence >= 0.8 ? 'bg-yellow-500/20 text-yellow-400' :
                            recData.confidence >= 0.7 ? 'bg-orange-500/20 text-orange-400' :
                              'bg-red-500/20 text-red-400'
                          }`}>
                          {recData.confidence ? `${(recData.confidence * 100).toFixed(0)}%` : '85%'}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                // Standard mode: show demand forecasting and recommendations
                (recTable || []).map((r, idx) => {
                  // Calculate change from current production rate
                  const variance = r.recommended_production && r.production_rate ?
                    ((r.recommended_production - r.production_rate) / r.production_rate * 100).toFixed(1) : '—';
                  const absoluteChange = r.recommended_production && r.production_rate ?
                    r.recommended_production - r.production_rate : 0;
                  return (
                    <tr key={idx} className="border-b border-gray-800 hover:bg-gray-800/30 transition-colors">
                      <td className="px-4 py-3 text-gray-300 font-mono">{r.ds}</td>
                      <td className="px-4 py-3 text-white font-semibold">
                        {r.demand_pred?.toFixed ? r.demand_pred.toFixed(0) : r.demand_pred}
                      </td>
                      <td className="px-4 py-3 text-white font-semibold">
                        {r.recommended_production}
                      </td>
                      <td className="px-4 py-3">
                        {r.status === 'Increase' && (
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
                            <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5m0 0l5 5m-5-5v12" />
                            </svg>
                            Increase
                          </span>
                        )}
                        {r.status === 'Reduce' && (
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-red-500/20 text-red-400 border border-red-500/30">
                            <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 13l-5 5m0 0l-5-5m5 5V6" />
                            </svg>
                            Reduce
                          </span>
                        )}
                        {r.status === 'Maintain' && (
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-yellow-500/20 text-yellow-400 border border-yellow-500/30">
                            <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4" />
                            </svg>
                            Maintain
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-300">
                        {variance !== '—' ? (
                          <div className="text-sm">
                            <span className={`font-mono font-semibold ${parseFloat(variance) > 0 ? 'text-green-400' : parseFloat(variance) < 0 ? 'text-red-400' : 'text-gray-400'}`}>
                              {parseFloat(variance) > 0 ? '+' : ''}{variance}%
                            </span>
                            <div className={`text-xs ${parseFloat(variance) > 0 ? 'text-green-300' : parseFloat(variance) < 0 ? 'text-red-300' : 'text-gray-500'}`}>
                              ({absoluteChange > 0 ? '+' : ''}{absoluteChange} units)
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400 font-mono">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {(useMultivariate ? (!multivariateData || multivariateData.length === 0) : (!recTable || recTable.length === 0)) && (
          <div className="text-center py-8 text-gray-400">
            <svg className="w-12 h-12 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            <p>
              {useMultivariate ?
                'No multi-variate forecasts available. Run multi-variate analysis to see all predicted variables.' :
                'No recommendations available. Run forecasts to generate procurement insights.'
              }
            </p>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};

export default PriceInsights;
