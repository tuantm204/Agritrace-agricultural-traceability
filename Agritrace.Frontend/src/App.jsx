import { BrowserRouter } from 'react-router-dom'
import AppRouter from './routes/AppRouter'
import { store, logout } from './app/store'
import { setAuthFailureHandler } from './services/axiosClient'
import { queryClient } from './app/queryClient'

setAuthFailureHandler(() => {
  store.dispatch(logout())
  queryClient.clear()
})

export default function App() {
  return (
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  )
}
