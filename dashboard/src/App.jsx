import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ThemeProvider } from './context/ThemeContext.jsx'
import { NotificationProvider } from './context/NotificationContext.jsx'
import ToastContainer from './components/Toast.jsx'
import Login from './pages/Login.jsx'
import ForgotPassword from './pages/ForgotPassword.jsx'
import ResetPassword from './pages/ResetPassword.jsx'
import Overview from './pages/Overview.jsx'
import Submissions from './pages/Submissions.jsx'
import Agents from './pages/Agents.jsx'
import Scammers from './pages/Scammers.jsx'
import Seeding from './pages/Seeding.jsx'
import Health from './pages/Health.jsx'
import { auth } from './lib/api.js'

function Protected({ children }) {
  const loc = useLocation()
  if (!auth.isAuthed()) return <Navigate to="/login" state={{ from: loc }} replace />
  return children
}

export default function App() {
  return (
    <ThemeProvider>
      <NotificationProvider>
        <Routes>
          <Route path="/login"            element={<Login />} />
          <Route path="/forgot-password"  element={<ForgotPassword />} />
          <Route path="/reset-password"   element={<ResetPassword />} />
          <Route path="/"                 element={<Protected><Overview /></Protected>} />
          <Route path="/submissions" element={<Protected><Submissions /></Protected>} />
          <Route path="/agents"      element={<Protected><Agents /></Protected>} />
          <Route path="/scammers"    element={<Protected><Scammers /></Protected>} />
          <Route path="/seeding"     element={<Protected><Seeding /></Protected>} />
          <Route path="/health"      element={<Protected><Health /></Protected>} />
          <Route path="*"            element={<Navigate to="/" replace />} />
        </Routes>
        <ToastContainer />
      </NotificationProvider>
    </ThemeProvider>
  )
}
