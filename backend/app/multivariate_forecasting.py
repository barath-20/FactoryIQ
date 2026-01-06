"""
Multi-variate Forecasting Module
Predicts multiple related business variables simultaneously
"""

import os
import pandas as pd
import numpy as np
from typing import Dict, Any, List, Tuple
from sklearn.multioutput import MultiOutputRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error
import warnings
warnings.filterwarnings('ignore')

try:
    from xgboost import XGBRegressor
    XGBOOST_AVAILABLE = True
except ImportError:
    XGBOOST_AVAILABLE = False

try:
    from prophet import Prophet
    PROPHET_AVAILABLE = True
except ImportError:
    PROPHET_AVAILABLE = False


class MultiVariateForecaster:
    """
    Multi-variate time series forecasting for manufacturing analytics
    """
    
    def __init__(self, target_variables: List[str] = None):
        self.target_variables = target_variables or [
            'demand', 'price', 'inventory_level', 'lead_time', 'seasonality_factor'
        ]
        self.models = {}
        self.scalers = {}
        self.feature_columns = []
        self.is_fitted = False
        
    def _generate_synthetic_multivariate_data(self, n_months: int = 72) -> pd.DataFrame:
        """Generate synthetic multi-variate time series data"""
        np.random.seed(42)
        
        # Create date range
        dates = pd.date_range(
            end=pd.Timestamp.today().to_period('M').to_timestamp(), 
            periods=n_months, 
            freq='MS'
        )
        
        t = np.arange(n_months)
        
        # Base trends and seasonality
        seasonal_demand = 300 * np.cos(2 * np.pi * (t % 12) / 12 + 0.5)
        seasonal_price = 1000 * np.sin(2 * np.pi * (t % 12) / 12)
        
        # Correlated variables with realistic relationships
        base_demand = 3000 + 10 * t + seasonal_demand + np.random.normal(0, 150, n_months)
        
        # Price inversely correlated with demand (supply/demand dynamics)
        base_price = 22000 - 0.5 * (base_demand - 3000) + seasonal_price + np.random.normal(0, 500, n_months)
        
        # Inventory follows demand patterns with lag
        inventory_target = base_demand * 1.2  # 20% safety stock
        inventory_level = np.zeros(n_months)
        inventory_level[0] = inventory_target[0]
        
        for i in range(1, n_months):
            # Inventory = previous_inventory + production - demand + noise
            production = inventory_target[i] * 0.8 + inventory_target[i-1] * 0.2
            inventory_level[i] = max(0, inventory_level[i-1] + production - base_demand[i-1] + np.random.normal(0, 50))
        
        # Lead time affected by demand volatility and seasonality
        demand_volatility = pd.Series(base_demand).rolling(3).std().fillna(0)
        base_lead_time = 15 + 0.01 * demand_volatility + 3 * np.sin(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 2, n_months)
        base_lead_time = np.clip(base_lead_time, 5, 30)  # Realistic range: 5-30 days
        
        # Seasonality factor (strength of seasonal effect)
        seasonality_factor = 1.0 + 0.3 * np.sin(2 * np.pi * (t % 12) / 12) + np.random.normal(0, 0.1, n_months)
        seasonality_factor = np.clip(seasonality_factor, 0.5, 1.5)
        
        # Create DataFrame
        df = pd.DataFrame({
            'ds': dates,
            'demand': np.round(base_demand).astype(int),
            'price': np.round(base_price, 2),
            'inventory_level': np.round(inventory_level).astype(int),
            'lead_time': np.round(base_lead_time, 1),
            'seasonality_factor': np.round(seasonality_factor, 3)
        })
        
        return df
    
    def _create_multivariate_features(self, df: pd.DataFrame, lookback: int = 12) -> pd.DataFrame:
        """Create comprehensive feature set for multi-variate forecasting"""
        features_df = df.copy()
        
        # Lag features for each target variable
        for var in self.target_variables:
            if var in df.columns:
                for lag in range(1, lookback + 1):
                    features_df[f'{var}_lag_{lag}'] = df[var].shift(lag)
                
                # Rolling statistics
                for window in [3, 6, 12]:
                    features_df[f'{var}_ma_{window}'] = df[var].rolling(window).mean()
                    features_df[f'{var}_std_{window}'] = df[var].rolling(window).std()
                
                # Momentum indicators
                features_df[f'{var}_momentum_3'] = df[var].pct_change(3)
                features_df[f'{var}_momentum_6'] = df[var].pct_change(6)
        
        # Cross-variable relationships
        if 'demand' in df.columns and 'price' in df.columns:
            # Price elasticity of demand
            features_df['price_demand_ratio'] = df['price'] / (df['demand'] + 1)
            features_df['demand_price_corr_3'] = df['demand'].rolling(3).corr(df['price'].shift(1))
        
        if 'inventory_level' in df.columns and 'demand' in df.columns:
            # Inventory turnover
            features_df['inventory_turnover'] = df['demand'] / (df['inventory_level'] + 1)
            features_df['stockout_risk'] = (df['inventory_level'] < df['demand'] * 0.5).astype(int)
        
        # Temporal features
        features_df['month'] = features_df['ds'].dt.month
        features_df['quarter'] = features_df['ds'].dt.quarter
        features_df['month_sin'] = np.sin(2 * np.pi * features_df['month'] / 12)
        features_df['month_cos'] = np.cos(2 * np.pi * features_df['month'] / 12)
        features_df['quarter_sin'] = np.sin(2 * np.pi * features_df['quarter'] / 4)
        features_df['quarter_cos'] = np.cos(2 * np.pi * features_df['quarter'] / 4)
        
        # Trend features
        features_df['time_index'] = range(len(features_df))
        features_df['time_squared'] = features_df['time_index'] ** 2
        
        return features_df
    
    def prepare_data(self, df: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray, List[str]]:
        """Prepare data for multi-variate forecasting"""
        # Create features
        features_df = self._create_multivariate_features(df)
        
        # Select feature columns (exclude target variables and date)
        exclude_cols = ['ds'] + self.target_variables
        feature_cols = [col for col in features_df.columns if col not in exclude_cols]
        
        # Remove rows with NaN values (due to lag features)
        features_df = features_df.dropna()
        
        if len(features_df) == 0:
            raise ValueError("No valid data after feature engineering")
        
        # Prepare X (features) and y (targets)
        X = features_df[feature_cols].values
        y = features_df[self.target_variables].values
        
        self.feature_columns = feature_cols
        
        return X, y, feature_cols
    
    def fit(self, df: pd.DataFrame, model_type: str = 'xgboost') -> Dict[str, Any]:
        """Fit multi-variate forecasting models"""
        try:
            X, y, feature_cols = self.prepare_data(df)
            
            # Split data for validation
            split_idx = int(len(X) * 0.8)
            X_train, X_val = X[:split_idx], X[split_idx:]
            y_train, y_val = y[:split_idx], y[split_idx:]
            
            # Scale features
            self.scalers['features'] = StandardScaler()
            X_train_scaled = self.scalers['features'].fit_transform(X_train)
            X_val_scaled = self.scalers['features'].transform(X_val)
            
            # Scale targets
            self.scalers['targets'] = StandardScaler()
            y_train_scaled = self.scalers['targets'].fit_transform(y_train)
            
            # Choose base model with fallback
            if model_type == 'xgboost' and XGBOOST_AVAILABLE:
                try:
                    base_model = XGBRegressor(
                        n_estimators=200,
                        learning_rate=0.05,
                        max_depth=6,
                        random_state=42,
                        n_jobs=-1
                    )
                except Exception as e:
                    print(f"XGBoost initialization failed, falling back to RandomForest: {e}")
                    base_model = RandomForestRegressor(
                        n_estimators=200,
                        max_depth=10,
                        random_state=42,
                        n_jobs=-1
                    )
            else:
                base_model = RandomForestRegressor(
                    n_estimators=200,
                    max_depth=10,
                    random_state=42,
                    n_jobs=-1
                )
            
            # Multi-output wrapper
            self.models['multivariate'] = MultiOutputRegressor(base_model)
            
            # Fit model
            self.models['multivariate'].fit(X_train_scaled, y_train_scaled)
            
            # Validation predictions
            y_val_pred_scaled = self.models['multivariate'].predict(X_val_scaled)
            y_val_pred = self.scalers['targets'].inverse_transform(y_val_pred_scaled)
            
            # Calculate metrics for each target variable
            metrics = {}
            for i, var in enumerate(self.target_variables):
                if i < y_val.shape[1]:  # Ensure we have this target
                    mae = mean_absolute_error(y_val[:, i], y_val_pred[:, i])
                    rmse = np.sqrt(mean_squared_error(y_val[:, i], y_val_pred[:, i]))
                    mape = np.mean(np.abs((y_val[:, i] - y_val_pred[:, i]) / (y_val[:, i] + 1e-8))) * 100
                    
                    metrics[var] = {
                        'mae': float(mae),
                        'rmse': float(rmse),
                        'mape': float(mape)
                    }
            
            self.is_fitted = True
            
            return {
                'success': True,
                'metrics': metrics,
                'model_type': model_type,
                'n_features': len(feature_cols),
                'training_samples': len(X_train)
            }
            
        except Exception as e:
            return {
                'success': False,
                'error': str(e),
                'metrics': {}
            }
    
    def forecast(self, df: pd.DataFrame, horizon: int = 18) -> Dict[str, Any]:
        """Generate multi-variate forecasts"""
        if not self.is_fitted:
            return {'success': False, 'error': 'Model not fitted'}
        
        try:
            # Prepare recent data for forecasting
            recent_data = df.tail(24).copy()  # Use last 24 months for context
            
            # Generate forecast dates
            last_date = df['ds'].iloc[-1]
            forecast_dates = pd.date_range(
                start=last_date + pd.offsets.MonthBegin(1),
                periods=horizon,
                freq='MS'
            )
            
            # Initialize predictions array
            predictions = {var: [] for var in self.target_variables}
            
            # Iterative forecasting
            current_data = recent_data.copy()
            
            for step in range(horizon):
                # Create features for current step
                features_df = self._create_multivariate_features(current_data)
                
                if len(features_df) == 0:
                    break
                
                # Get latest feature vector
                latest_features = features_df[self.feature_columns].iloc[-1:].values
                
                # Handle missing features
                if np.isnan(latest_features).any():
                    latest_features = np.nan_to_num(latest_features, nan=0.0)
                
                # Scale features
                latest_features_scaled = self.scalers['features'].transform(latest_features)
                
                # Predict
                pred_scaled = self.models['multivariate'].predict(latest_features_scaled)
                pred = self.scalers['targets'].inverse_transform(pred_scaled)[0]
                
                # Store predictions
                for i, var in enumerate(self.target_variables):
                    if i < len(pred):
                        predictions[var].append(float(pred[i]))
                
                # Add prediction to current_data for next iteration
                new_row = {
                    'ds': forecast_dates[step],
                    **{var: predictions[var][-1] for var in self.target_variables if predictions[var]}
                }
                current_data = pd.concat([current_data, pd.DataFrame([new_row])], ignore_index=True)
            
            # Create forecast DataFrame
            forecast_df = pd.DataFrame({
                'ds': forecast_dates[:len(predictions['demand'])],
                **{var: predictions[var] for var in self.target_variables if predictions[var]}
            })
            
            return {
                'success': True,
                'forecast': forecast_df,
                'horizon': len(forecast_df),
                'variables': list(predictions.keys())
            }
            
        except Exception as e:
            return {
                'success': False,
                'error': str(e),
                'forecast': pd.DataFrame()
            }


def ensure_multivariate_data_available(csv_path: str, n_months: int = 72) -> None:
    """Ensure multi-variate data file exists"""
    try:
        if os.path.exists(csv_path):
            return
        
        # Create directory if it doesn't exist
        dir_path = os.path.dirname(csv_path)
        if dir_path:  # Only create if there's a directory path
            os.makedirs(dir_path, exist_ok=True)
        
        # Generate synthetic multi-variate data
        forecaster = MultiVariateForecaster()
        df = forecaster._generate_synthetic_multivariate_data(n_months)
        df.to_csv(csv_path, index=False)
    except Exception as e:
        print(f"Error creating multivariate data: {e}")
        raise


def run_multivariate_forecast(
    csv_path: str, 
    horizon: int = 18, 
    model_type: str = 'xgboost',
    outputs_dir: str = None
) -> Dict[str, Any]:
    """Run complete multi-variate forecasting pipeline"""
    
    try:
        # Ensure data exists
        try:
            ensure_multivariate_data_available(csv_path)
        except Exception as e:
            return {
                'success': False,
                'error': f'Data preparation failed: {str(e)}',
                'forecasts': [],
                'metrics': {}
            }
        
        # Load data
        try:
            df = pd.read_csv(csv_path, parse_dates=['ds'])
            if df.empty:
                raise ValueError("Data file is empty")
        except Exception as e:
            return {
                'success': False,
                'error': f'Data loading failed: {str(e)}',
                'forecasts': [],
                'metrics': {}
            }
        
        # Initialize forecaster
        try:
            forecaster = MultiVariateForecaster()
        except Exception as e:
            return {
                'success': False,
                'error': f'Forecaster initialization failed: {str(e)}',
                'forecasts': [],
                'metrics': {}
            }
        
        # Fit model
        try:
            fit_result = forecaster.fit(df, model_type=model_type)
            if not fit_result['success']:
                return fit_result
        except Exception as e:
            return {
                'success': False,
                'error': f'Model fitting failed: {str(e)}',
                'forecasts': [],
                'metrics': {}
            }
        
        # Generate forecasts
        try:
            forecast_result = forecaster.forecast(df, horizon=horizon)
            if not forecast_result['success']:
                return forecast_result
        except Exception as e:
            return {
                'success': False,
                'error': f'Forecasting failed: {str(e)}',
                'forecasts': [],
                'metrics': {}
            }
        
        # Generate visualizations if outputs_dir provided
        html_files = {}
        if outputs_dir:
            try:
                html_files = _create_multivariate_visualizations(
                    df, forecast_result['forecast'], outputs_dir
                )
            except Exception as e:
                print(f"Visualization creation failed: {e}")
                # Don't fail the entire process for visualization errors
        
        # Prepare historical data
        try:
            historical_data = df.tail(24).to_dict(orient='records')
            # Convert timestamps to strings for JSON serialization
            for record in historical_data:
                if 'ds' in record and hasattr(record['ds'], 'strftime'):
                    record['ds'] = record['ds'].strftime('%Y-%m-%d')
        except Exception as e:
            print(f"Historical data preparation failed: {e}")
            historical_data = []
        
        # Prepare forecast data
        try:
            forecasts = forecast_result['forecast'].to_dict(orient='records')
            # Convert timestamps to strings for JSON serialization
            for record in forecasts:
                if 'ds' in record and hasattr(record['ds'], 'strftime'):
                    record['ds'] = record['ds'].strftime('%Y-%m-%d')
        except Exception as e:
            print(f"Forecast data preparation failed: {e}")
            forecasts = []
        
        return {
            'success': True,
            'historical_data': historical_data,
            'forecasts': forecasts,
            'metrics': fit_result.get('metrics', {}),
            'model_info': {
                'type': model_type,
                'features': fit_result.get('n_features', 0),
                'training_samples': fit_result.get('training_samples', 0)
            },
            'visualizations': html_files
        }
        
    except Exception as e:
        return {
            'success': False,
            'error': f'Pipeline execution failed: {str(e)}',
            'forecasts': [],
            'metrics': {}
        }


def _create_multivariate_visualizations(
    historical_df: pd.DataFrame, 
    forecast_df: pd.DataFrame, 
    outputs_dir: str
) -> Dict[str, str]:
    """Create interactive visualizations for multi-variate forecasts"""
    
    html_files = {}
    
    try:
        import plotly.graph_objects as go
        from plotly.subplots import make_subplots
        
        # Create comprehensive dashboard
        fig = make_subplots(
            rows=3, cols=2,
            subplot_titles=[
                'Demand Forecast', 'Price Forecast',
                'Inventory Level Forecast', 'Lead Time Forecast',
                'Seasonality Factor', 'Cross-Variable Analysis'
            ],
            specs=[
                [{"secondary_y": False}, {"secondary_y": False}],
                [{"secondary_y": False}, {"secondary_y": False}],
                [{"secondary_y": False}, {"secondary_y": True}]
            ]
        )
        
        variables_config = [
            ('demand', 1, 1, 'Demand', 'blue'),
            ('price', 1, 2, 'Price ($)', 'green'),
            ('inventory_level', 2, 1, 'Inventory', 'orange'),
            ('lead_time', 2, 2, 'Lead Time (days)', 'red'),
            ('seasonality_factor', 3, 1, 'Seasonality Factor', 'purple')
        ]
        
        for var, row, col, title, color in variables_config:
            if var in historical_df.columns and var in forecast_df.columns:
                # Historical data
                fig.add_trace(
                    go.Scatter(
                        x=historical_df['ds'],
                        y=historical_df[var],
                        mode='lines',
                        name=f'Historical {title}',
                        line=dict(color=color),
                        showlegend=(row == 1 and col == 1)
                    ),
                    row=row, col=col
                )
                
                # Forecast data
                fig.add_trace(
                    go.Scatter(
                        x=forecast_df['ds'],
                        y=forecast_df[var],
                        mode='lines+markers',
                        name=f'Forecast {title}',
                        line=dict(color=color, dash='dash'),
                        showlegend=(row == 1 and col == 1)
                    ),
                    row=row, col=col
                )
        
        # Cross-variable analysis (demand vs price)
        if 'demand' in historical_df.columns and 'price' in historical_df.columns:
            fig.add_trace(
                go.Scatter(
                    x=historical_df['demand'],
                    y=historical_df['price'],
                    mode='markers',
                    name='Historical Demand vs Price',
                    marker=dict(color='blue', opacity=0.6)
                ),
                row=3, col=2
            )
            
            if 'demand' in forecast_df.columns and 'price' in forecast_df.columns:
                fig.add_trace(
                    go.Scatter(
                        x=forecast_df['demand'],
                        y=forecast_df['price'],
                        mode='markers',
                        name='Forecast Demand vs Price',
                        marker=dict(color='red', opacity=0.8, symbol='diamond')
                    ),
                    row=3, col=2
                )
        
        fig.update_layout(
            height=1000,
            title_text="Multi-Variate Manufacturing Forecasts",
            showlegend=True
        )
        
        # Save main dashboard
        main_html = os.path.join(outputs_dir, 'multivariate_forecast.html')
        fig.write_html(main_html)
        html_files['main'] = '/outputs/' + os.path.basename(main_html)
        
    except Exception as e:
        print(f"Visualization creation failed: {e}")
    
    return html_files