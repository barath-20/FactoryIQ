import os
import pandas as pd
import numpy as np
from typing import Dict, Any


def ensure_data_available(csv_path: str, n_months: int = 72) -> None:
    if os.path.exists(csv_path):
        return
    os.makedirs(os.path.dirname(csv_path), exist_ok=True)
    # generate synthetic price/demand similar to your generator
    rng = np.random.default_rng(42)
    idx = pd.date_range(end=pd.Timestamp.today().to_period('M').to_timestamp(), periods=n_months, freq='MS')
    t = np.arange(n_months)
    base_price = 20000 + 50 * t
    seasonal = 1000 * np.sin(2 * np.pi * (t % 12) / 12)
    noise = rng.normal(0, 500, size=n_months)
    price = base_price + seasonal + noise
    base_demand = 3000 - 0.05 * (price - price.mean())
    demand_season = 300 * np.cos(2 * np.pi * (t % 12) / 12 + 0.5)
    demand_noise = rng.normal(0, 150, size=n_months)
    demand = np.clip(base_demand + demand_season + demand_noise, a_min=50, a_max=None).round().astype(int)
    df = pd.DataFrame({'ds': idx, 'price': price.round(2), 'demand': demand})
    df.to_csv(csv_path, index=False)


def load_data(csv_path: str) -> pd.DataFrame:
    return pd.read_csv(csv_path, parse_dates=['ds']).sort_values('ds').reset_index(drop=True)


def run_price_forecast(df: pd.DataFrame, horizon: int, use_prophet: bool, outputs_dir: str) -> Dict[str, Any]:
    result: Dict[str, Any] = {"used_prophet": False, "warnings": []}
    html_path = os.path.join(outputs_dir, 'price_forecast.html')
    # add preview indicators similar to streamlit app
    try:
        prev = df.copy()
        prev['ma_3'] = prev['price'].rolling(3, min_periods=1).mean().round(2)
        prev['ma_6'] = prev['price'].rolling(6, min_periods=1).mean().round(2)
        prev['return'] = prev['price'].pct_change().fillna(0)
        mu = prev['return'].rolling(12).mean()
        sd = prev['return'].rolling(12).std().replace(0, np.nan)
        prev['zscore'] = (prev['return'] - mu) / (sd + 1e-9)
        prev['spike'] = prev['zscore'].abs() > 2.5
        result['preview'] = prev
    except Exception:
        result['preview'] = df
    try:
        if use_prophet:
            from prophet import Prophet  # type: ignore
            m = Prophet(yearly_seasonality=True, weekly_seasonality=False, daily_seasonality=False)
            p_df = df.rename(columns={'price': 'y'})[['ds', 'y']]
            m.fit(p_df)
            future = m.make_future_dataframe(periods=horizon, freq='MS')
            forecast = m.predict(future)
            # simple HTML export using plotly-compatible fallback
            try:
                import plotly.graph_objects as go  # type: ignore
                fig = go.Figure()
                fig.add_trace(go.Scatter(name='Observed', x=df['ds'], y=df['price'], mode='lines'))
                pred = forecast[['ds', 'yhat', 'yhat_lower', 'yhat_upper']]
                fig.add_trace(go.Scatter(name='Forecast', x=pred['ds'], y=pred['yhat'], mode='lines', line=dict(color='orange')))
                os.makedirs(outputs_dir, exist_ok=True)
                fig.write_html(html_path)
                result['html'] = '/outputs/' + os.path.basename(html_path)
            except Exception as e:
                result['warnings'].append(f'Price chart export failed: {e}')
            result['used_prophet'] = True
        return result
    except Exception as e:
        result['warnings'].append(f'Prophet price forecast failed: {e}')
        return result


def _create_lag_features(vals: np.ndarray) -> Dict[str, float]:
    feats: Dict[str, float] = {}
    for lag in range(1, 13):
        feats[f'lag_{lag}'] = vals[-lag]
    feats['rmean_3'] = float(np.mean(vals[-3:]))
    feats['rmean_6'] = float(np.mean(vals[-6:]))
    return feats


def run_demand_forecast(df: pd.DataFrame, horizon: int, model_choice: str, blend_alpha: float, outputs_dir: str) -> Dict[str, Any]:
    data = df[['ds', 'demand']].copy().reset_index(drop=True)
    last_known = data.set_index('ds')['demand']
    last_vals = last_known.iloc[-12:].values.tolist()

    # train simple XGBoost on lag features
    from xgboost import XGBRegressor  # type: ignore
    feat_rows = []
    for i in range(12, len(data)):
        feats = _create_lag_features(last_known.iloc[i-12:i].values)
        # month cyclical
        m = data['ds'].iloc[i].month
        feats['month_sin'] = float(np.sin(2 * np.pi * m / 12))
        feats['month_cos'] = float(np.cos(2 * np.pi * m / 12))
        feats['y'] = float(last_known.iloc[i])
        feat_rows.append(feats)
    feat_df = pd.DataFrame(feat_rows)
    X = feat_df.drop(columns=['y'])
    y = feat_df['y']
    model = XGBRegressor(n_estimators=200, learning_rate=0.05, random_state=42)
    mae = None
    rmse = None
    if len(X) > 0:
        # simple holdout for metrics (last 12 or quarter of data)
        holdout_n = min(12, len(X) // 4) if len(X) >= 8 else 0
        if holdout_n >= 1:
            X_train, X_hold = X.iloc[:-holdout_n], X.iloc[-holdout_n:]
            y_train, y_hold = y.iloc[:-holdout_n], y.iloc[-holdout_n:]
            model.fit(X_train, y_train)
            hold_preds = model.predict(X_hold)
            from sklearn.metrics import mean_absolute_error  # type: ignore
            mae = float(mean_absolute_error(y_hold, hold_preds))
            rmse = float(np.sqrt(((y_hold - hold_preds) ** 2).mean()))
        else:
            model.fit(X, y)

    preds = []
    cur_vals = last_vals.copy()
    forecast_index = pd.date_range(start=data['ds'].iloc[-1] + pd.offsets.MonthBegin(1), periods=horizon, freq='MS')
    for step in range(horizon):
        feats = _create_lag_features(np.array(cur_vals[-12:]))
        m = forecast_index[step].month
        feats['month_sin'] = float(np.sin(2 * np.pi * m / 12))
        feats['month_cos'] = float(np.cos(2 * np.pi * m / 12))
        X_next = pd.DataFrame([feats])
        p = float(model.predict(X_next)[0]) if len(X) > 0 else float(cur_vals[-1])
        p = max(0.0, p)
        preds.append(p)
        cur_vals.append(p)
    forecast_df = pd.DataFrame({'ds': forecast_index, 'demand_pred': np.array(preds).astype(float)})
    meta = {'train_last_value': int(last_known.iloc[-1]), 'mae': mae, 'rmse': rmse}
    # optional blend with prophet if requested
    warnings: list[str] = []
    if model_choice.lower().startswith('blend'):
        try:
            from prophet import Prophet  # type: ignore
            prophet_df = df[['ds', 'demand']].rename(columns={'demand': 'y'})
            pm = Prophet(yearly_seasonality=True, weekly_seasonality=False, daily_seasonality=False)
            pm.fit(prophet_df)
            future = pm.make_future_dataframe(periods=horizon, freq='MS')
            pf = pm.predict(future)
            pf_sub = pf[['ds', 'yhat']].set_index('ds').reindex(forecast_index).reset_index()
            prop_preds = pf_sub['yhat'].astype(float).values
            blended = blend_alpha * forecast_df['demand_pred'].values + (1 - blend_alpha) * prop_preds
            forecast_df['demand_pred'] = blended.astype(float)
        except Exception as e:
            warnings.append(f'Prophet blend failed: {e}')
    html_path = os.path.join(outputs_dir, 'demand_forecast.html')
    try:
        import plotly.graph_objects as go  # type: ignore
        fig = go.Figure()
        fig.add_trace(go.Bar(name='Observed', x=df['ds'], y=df['demand']))
        fig.add_trace(go.Scatter(name='Forecast', x=forecast_df['ds'], y=forecast_df['demand_pred'], mode='lines+markers', line=dict(color='red')))
        os.makedirs(outputs_dir, exist_ok=True)
        fig.write_html(html_path)
        html_rel = '/outputs/' + os.path.basename(html_path)
    except Exception as e:
        html_rel = None
        warnings.append(f'Demand chart export failed: {e}')
    return {"forecast": forecast_df, "meta": meta, "html": html_rel, "warnings": warnings}


def build_recommendations(forecast_df: pd.DataFrame, last_actual: int, safety_stock_rate: float = 0.1) -> pd.DataFrame:
    df = forecast_df.copy()
    df['recommended_production'] = (df['demand_pred'] * (1.0 + safety_stock_rate)).round().astype(int)
    df['last_actual'] = int(last_actual)
    df['production_rate'] = int(last_actual)
    def status(row):
        if row['recommended_production'] > row['production_rate'] * 1.05:
            return 'Increase'
        if row['recommended_production'] < row['production_rate'] * 0.95:
            return 'Reduce'
        return 'Maintain'
    df['status'] = df.apply(status, axis=1)
    return df


