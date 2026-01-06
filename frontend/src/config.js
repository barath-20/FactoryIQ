```javascript
const config = {
    API_URL: process.env.REACT_APP_API_URL || 'http://localhost:8000',
    get WS_URL() {
        return this.API_URL.replace(/^http/, 'ws');
    }
};

export default config;
```
