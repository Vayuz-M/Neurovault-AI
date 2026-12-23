import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authApi } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]   = useState(null)
  const [token, setToken] = useState(() => localStorage.getItem('nv_token'))
  const [loading, setLoading] = useState(true)
  const [unreachable, setUnreachable] = useState(false)

  const fetchMe = useCallback(async () => {
    if (!token) { setLoading(false); return }
    try {
      const me = await authApi.me()
      setUser(me)
      setUnreachable(false)
    } catch (err) {
      // Only a rejected token ends the session. A sleeping server must not.
      if (err.response?.status === 401) {
        localStorage.removeItem('nv_token')
        setToken(null)
      } else {
        setUnreachable(true)
      }
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { fetchMe() }, [fetchMe])

  const retry = () => { setLoading(true); fetchMe() }

  const login = async (email, password) => {
    const data = await authApi.login(email, password)
    localStorage.setItem('nv_token', data.access_token)
    setToken(data.access_token)
    setUser(data.user)
    return data
  }

  const register = async (email, fullName, password) => {
    const data = await authApi.register(email, fullName, password)
    localStorage.setItem('nv_token', data.access_token)
    setToken(data.access_token)
    setUser(data.user)
    return data
  }

  const updateName = async fullName => {
    await authApi.updateName(fullName)
    setUser(u => ({ ...u, full_name: fullName }))
  }

  const changePassword = async (current, next) => {
    const data = await authApi.changePassword(current, next)
    localStorage.setItem('nv_token', data.access_token)
    setToken(data.access_token)
  }

  const logout = () => {
    localStorage.removeItem('nv_token')
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, unreachable, retry, login, register, updateName, changePassword, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
