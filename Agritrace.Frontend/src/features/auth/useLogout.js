import { useCallback } from 'react'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { logout } from '../../app/store'
import { queryClient } from '../../app/queryClient'
import { tokenStorage } from '../../services/tokenStorage'
import { authApi } from './api'

export function useLogout() {
  const navigate = useNavigate()
  const dispatch = useDispatch()
  return useCallback(async () => {
    try {
      await authApi.logout(tokenStorage.getRefreshToken())
    } catch {
      // Vẫn đăng xuất cục bộ dù BE lỗi.
    }
    tokenStorage.clear()
    dispatch(logout())
    navigate('/login', { replace: true })
    queryClient.clear()
  }, [dispatch, navigate])
}
