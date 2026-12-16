import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Alert, App as AntApp, Button, Checkbox, Divider, Input, Typography } from 'antd'
import { ArrowLeftOutlined, LockOutlined, MailOutlined } from '@ant-design/icons'
import { useDispatch } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from './api'
import { setCredentials } from '../../app/store'
import { tokenStorage } from '../../services/tokenStorage'
import { parseError } from '../../utils/errorHandler'

const REMEMBER_EMAIL_KEY = 'agritrace_remember_email'
const MIN_LEN_MSG = 'Tối thiểu 8 ký tự'
const schema = yup.object({
  email: yup.string().email('Email không hợp lệ').required('Vui lòng nhập email'),
  password: yup.string().min(8, MIN_LEN_MSG).required('Vui lòng nhập mật khẩu'),
})

export default function LoginPage() {
  const { message } = AntApp.useApp()
  const dispatch = useDispatch()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const savedEmail = typeof window !== 'undefined' ? localStorage.getItem(REMEMBER_EMAIL_KEY) || '' : ''
  const [remember, setRemember] = useState(Boolean(savedEmail))

  const { control, handleSubmit, formState: { errors } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { email: savedEmail, password: '' },
  })

  const mutation = useMutation({
    mutationFn: authApi.login,
    onSuccess: (data, variables) => {
      if (remember && variables?.email) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, variables.email.trim())
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY)
      }
      tokenStorage.setTokens(data)
      qc.removeQueries()
      dispatch(setCredentials({ user: data.user, accessToken: data.accessToken }))
      navigate('/dashboard', { replace: true })
    },
  })
  const err = mutation.error ? parseError(mutation.error) : null

  return (
    <div className="w-full">
      {/* Logo & tiêu đề */}
      <div className="flex flex-col items-center text-center mb-7">
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            overflow: 'hidden',
            marginBottom: 10,
            border: '2px solid #dcfce7',
            boxShadow: '0 2px 10px rgba(21, 128, 61, 0.1)',
          }}
        >
          <img
            src="/logo.jpg"
            alt="AgriTrace"
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.28)' }}
          />
        </div>
        <div className="text-lg font-bold text-green-700 mb-3">AgriTrace</div>
        <h1 className="text-2xl font-bold text-gray-900 m-0">Đăng nhập hệ thống</h1>
        <p className="text-sm text-gray-500 mt-1.5 mb-0">
          Nhập thông tin tài khoản của bạn để tiếp tục
        </p>
      </div>

      {/* Form đăng nhập */}
      <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-gray-700 mb-1.5">
            Email
          </label>
          <Controller
            name="email"
            control={control}
            render={({ field }) => (
              <Input
                id="login-email"
                size="large"
                prefix={<MailOutlined className="text-gray-400" />}
                placeholder="email@agritrace.vn"
                autoComplete="username"
                {...field}
                status={errors.email ? 'error' : ''}
              />
            )}
          />
          {errors.email && (
            <Typography.Text type="danger" className="text-xs mt-1 block">
              {errors.email.message}
            </Typography.Text>
          )}
        </div>

        <div>
          <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1.5">
            Mật khẩu
          </label>
          <Controller
            name="password"
            control={control}
            render={({ field }) => (
              <Input.Password
                id="login-password"
                size="large"
                prefix={<LockOutlined className="text-gray-400" />}
                placeholder="Nhập mật khẩu"
                autoComplete="current-password"
                {...field}
                status={errors.password ? 'error' : ''}
              />
            )}
          />
          {errors.password && (
            <Typography.Text type="danger" className="text-xs mt-1 block">
              {errors.password.message}
            </Typography.Text>
          )}
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <Checkbox checked={remember} onChange={(e) => setRemember(e.target.checked)}>
            <span className="text-sm text-gray-600">Ghi nhớ đăng nhập</span>
          </Checkbox>
          <button
            type="button"
            onClick={() => message.info('Vui lòng liên hệ Quản trị viên tổ chức hoặc Quản trị hệ thống để được cấp lại mật khẩu.')}
            className="text-sm font-medium text-green-700 hover:text-green-800 bg-transparent border-0 p-0 cursor-pointer"
          >
            Quên mật khẩu?
          </button>
        </div>

        {err && <Alert type="error" showIcon message={err.messages.join(' | ')} />}

        <Button
          type="primary"
          htmlType="submit"
          size="large"
          block
          loading={mutation.isPending}
          style={{ height: 44, fontWeight: 600 }}
        >
          Đăng nhập
        </Button>
      </form>

      <Divider plain style={{ margin: '24px 0 8px' }}>
        <span className="text-xs text-gray-500 font-medium">Tài khoản nội bộ theo phân quyền</span>
      </Divider>
      <p className="text-center text-xs text-gray-400 mb-7">
        Nông trại · Cơ sở sơ chế · Kiểm định viên · Quản trị viên
      </p>

      <div className="text-center">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:text-green-800"
        >
          <ArrowLeftOutlined style={{ fontSize: 12 }} />
          <span>Quay lại trang tra cứu QR công khai</span>
        </Link>
      </div>
    </div>
  )
}
