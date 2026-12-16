import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useDispatch, useSelector } from 'react-redux'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Result, Spin } from 'antd'
import { authApi } from '../features/auth/api'
import { setUser } from '../app/store'
import { can } from '../config/permissions'

// permission (tùy chọn): khóa trong config/permissions.js
export default function ProtectedRoute({ permission }) {
  const dispatch = useDispatch()
  const location = useLocation()
  const { isAuthenticated, user } = useSelector((s) => s.auth)

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: authApi.me,
    enabled: isAuthenticated && !user,
    retry: false,
  })

  useEffect(() => {
    if (meQuery.data) dispatch(setUser(meQuery.data))
  }, [meQuery.data, dispatch])

  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />
  if (!user) return meQuery.isError ? <Navigate to="/login" replace /> : <Spin fullscreen />
  if (permission && !can(user.role, permission)) {
    return <Result status="403" title="403" subTitle="Bạn không có quyền truy cập trang này." />
  }
  return <Outlet />
}
