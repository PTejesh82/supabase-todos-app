import TaskManager from './components/TaskManager'
import Auth from './components/Auth'
import { useEffect, useState } from 'react'
import { supabase } from './supabase-client';

function App() {
  const [session, setsession] = useState<any>(null);

  const fetchSession = async () => {
    const currentSession = await supabase.auth.getSession();
    setsession(currentSession.data.session)
  }
  useEffect(() => {
    fetchSession();

    const { data: authListner } = supabase.auth.onAuthStateChange((_event, session) => {
      setsession(session)
    });
    return () => {
      authListner.subscription.unsubscribe();
    }
  }, [])

  const logout = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      console.log("logout error:", error);
      return;
    }
    setsession(null)
  }
  return (
    <>
      {session ?
        <>
          <div className="app-header">
            <button type="button" className="btn" onClick={logout}>
              Logout
            </button>
          </div>
          <TaskManager session={session} />
        </> :
        <Auth />}
    </>
  )
}

export default App
