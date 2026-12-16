import { configureStore, createSlice } from '@reduxjs/toolkit'
import { tokenStorage } from '../services/tokenStorage'

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    user: null,
    accessToken: tokenStorage.getAccessToken(),
    isAuthenticated: Boolean(tokenStorage.getAccessToken()),
    loading: false,
  },
  reducers: {
    setCredentials: (state, { payload }) => {
      state.user = payload.user ?? state.user
      state.accessToken = payload.accessToken ?? state.accessToken
      state.isAuthenticated = true
    },
    setUser: (state, { payload }) => {
      state.user = payload
    },
    setLoading: (state, { payload }) => {
      state.loading = payload
    },
    logout: (state) => {
      state.user = null
      state.accessToken = null
      state.isAuthenticated = false
    },
  },
})

export const { setCredentials, setUser, setLoading, logout } = authSlice.actions

export const store = configureStore({
  reducer: { auth: authSlice.reducer },
})
