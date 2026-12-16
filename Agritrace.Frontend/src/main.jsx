import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import 'antd/dist/reset.css'
import './index.css'
import App from './App.jsx'
import { store } from './app/store'
import { queryClient } from './app/queryClient'

dayjs.locale('vi')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <ConfigProvider
          locale={viVN}
          theme={{
            token: { colorPrimary: '#15803d', borderRadius: 8 },
            components: {
              Menu: {
                itemSelectedBg: '#ecfdf5',
                itemSelectedColor: '#15803d',
                itemHoverBg: '#f3f4f6',
                itemBorderRadius: 8,
                itemMarginInline: 8,
              },
            },
          }}
        >
          <AntApp>
            <App />
          </AntApp>
        </ConfigProvider>
      </QueryClientProvider>
    </Provider>
  </StrictMode>,
)
