"""
Simple Multi-variate Forecasting Fallback
Uses only basic libraries (pandas, numpy, sklearn) without XGBoost or Prophet
"""

import os
import pandas as pd
import numpy as np
from typing import Dict, Any, List
from sklearn.ensemble import RandomForestRegressor
from sklearn.multioutput import MultiOutputRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error


def generate_simple_multivariate_data(n_months: int = 72) -> pd.DataFrame:
    """Generate simple synthetic multi-variate data"""
    np.random.seed(42)
    
    # Create date range
    dates = pd.date_range(
        end=pd.Timestamp.today().to_period('M').to_timestamp(), 
        periods=n_months, 
        freq='MS'
    )
    
    t = np.arange(n_months)
    
    # Simple correlated variables
    base_demand = 3000 + 10 * t + 300 * np.cos(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 150, n_months)
    base_price = 22000 - 0.3 * (base_demand - 3000) + 1000 * np.sin(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 500, n_months)
    
    # Simple inventory and lead time
    inventory_level = base_demand * 1.2 + np.random.normal(0, 200, n_months)
    lead_time = 15 + 0.001 * base_demand + 3 * np.sin(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 2, n_months)
    lead_time = np.clip(lead_time, 5, 30)
    
    seasonality_factor = 1.0 + 0.3 * np.sin(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 0.1, n_months)
    seasonality_factor = np.clip(seasonality_factor, 0.5, 1.5)
    
    df = pd.DataFrame({
        'ds': dates,
        'demand': np.round(np.maximum(base_demand, 100)).astype(int),
        'price': np.round(np.maximum(base_price, 1000), 2),
        'inventory_level': np.round(np.maximum(inventory_level, 0)).astype(int),
        'lead_time': np.round(np.maximum(lead_time, 5), 1),
        'seasonality_factor': np.round(seasonality_factor, 3)
    })
    
    return df


def create_simple_features(df: pd.DataFrame) -> pd.DataFrame:
    """Create simple lag features"""
    features_df = df.copy()
    
    target_vars = ['demand', 'price', 'inventory_level', 'lead_time', 'seasonality_factor']
    
    # Simple lag features
    for var in target_vars:
        if var in df.columns:
            for lag in [1, 2, 3, 6, 12]:
                features_df[f'{var}_lag_{lag}'] = df[var].shift(lag)
            
            # Simple moving averages
            features_df[f'{var}_ma_3'] = df[var].rolling(3).mean()
            features_df[f'{var}_ma_6'] = df[var].rolling(6).mean()
    
    # Temporal features
    features_df['month'] = features_df['ds'].dt.month
    features_df['month_sin'] = np.sin(2 * np.pi * features_df['month'] / 12)
    features_df['month_cos'] = np.cos(2 * np.pi * features_df['month'] / 12)
    features_df['time_index'] = range(len(features_df))
    
    return features_df


def run_simple_multivariate_forecast(
    csv_path: str, 
    horizon: int = 18,
    outputs_dir: str = None
) -> Dict[str, Any]:
    """Run simple multi-variate forecasting using only basic libraries"""
    
    try:
        # Ensure data exists
        if not os.path.exists(csv_path):
            # Create directory only if csv_path has a directory component
            dir_path = os.path.dirname(csv_path)
            if dir_path:
                os.makedirs(dir_path, exist_ok=True)
            df = generate_simple_multivariate_data(72)
            df.to_csv(csv_path, index=False)
        else:
            df = pd.read_csv(csv_path, parse_dates=['ds'])
        
        # Create features
        features_df = create_simple_features(df)
        
        # Prepare data
        target_vars = ['demand', 'price', 'inventory_level', 'lead_time', 'seasonality_factor']
        exclude_cols = ['ds'] + target_vars
        feature_cols = [col for col in features_df.columns if col not in exclude_cols]
        
        # Remove rows with NaN
        clean_df = features_df.dropna()
        
        if len(clean_df) < 10:
            raise ValueError("Insufficient data after cleaning")
        
        X = clean_df[feature_cols].values
        y = clean_df[target_vars].values
        
        # Split for validation
        split_idx = int(len(X) * 0.8)
        X_train, X_val = X[:split_idx], X[split_idx:]
        y_train, y_val = y[:split_idx], y[split_idx:]
        
        # Scale data
        scaler_X = StandardScaler()
        scaler_y = StandardScaler()
        
        X_train_scaled = scaler_X.fit_transform(X_train)
        X_val_scaled = scaler_X.transform(X_val)
        y_train_scaled = scaler_y.fit_transform(y_train)
        
        # Train model
        model = MultiOutputRegressor(
            RandomForestRegressor(
                n_estimators=100,
                max_depth=8,
                random_state=42,
                n_jobs=-1
            )
        )
        
        model.fit(X_train_scaled, y_train_scaled)
        
        # Validation
        y_val_pred_scaled = model.predict(X_val_scaled)
        y_val_pred = scaler_y.inverse_transform(y_val_pred_scaled)
        
        # Calculate metrics
        metrics = {}
        for i, var in enumerate(target_vars):
            if i < y_val.shape[1]:
                mae = mean_absolute_error(y_val[:, i], y_val_pred[:, i])
                rmse = np.sqrt(mean_squared_error(y_val[:, i], y_val_pred[:, i]))
                metrics[var] = {'mae': float(mae), 'rmse': float(rmse)}
        
        # Generate forecasts
        recent_data = clean_df.tail(24).copy()
        predictions = []
        
        # Simple iterative forecasting
        for step in range(horizon):
            # Get latest features
            latest_features = recent_data[feature_cols].iloc[-1:].values
            latest_features = np.nan_to_num(latest_features, nan=0.0)
            
            # Scale and predict
            latest_scaled = scaler_X.transform(latest_features)
            pred_scaled = model.predict(latest_scaled)
            pred = scaler_y.inverse_transform(pred_scaled)[0]
            
            # Create prediction record
            next_date = recent_data['ds'].iloc[-1] + pd.offsets.MonthBegin(1)
            pred_record = {'ds': next_date}
            
            for i, var in enumerate(target_vars):
                if i < len(pred):
                    pred_record[var] = max(0, float(pred[i]))  # Ensure non-negative
            
            predictions.append(pred_record)
            
            # Add to recent_data for next iteration
            recent_data = pd.concat([recent_data, pd.DataFrame([pred_record])], ignore_index=True)
            recent_data = create_simple_features(recent_data).tail(24)
        
        # Format results
        forecast_df = pd.DataFrame(predictions)
        
        # Convert dates to strings for JSON serialization
        historical_data = df.tail(24).copy()
        historical_data['ds'] = historical_data['ds'].dt.strftime('%Y-%m-%d')
        
        forecast_df['ds'] = forecast_df['ds'].dt.strftime('%Y-%m-%d')
        
        return {
            'success': True,
            'historical_data': historical_data.to_dict(orient='records'),
            'forecasts': forecast_df.to_dict(orient='records'),
            'metrics': metrics,
            'model_info': {
                'type': 'simple_random_forest',
                'features': len(feature_cols),
                'training_samples': len(X_train)
            },
            'visualizations': {}
        }
        
    except Exception as e:
        return {
            'success': False,
            'error': str(e),
            'forecasts': [],
            'metrics': {}
        }