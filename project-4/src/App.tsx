import { useEffect, useState, type FormEvent } from 'react'
import './App.css'
import { supabase } from './supabase-client'

type Task = {
  id: number
  title: string
  description: string
}

function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')

  function resetForm() {
    setTitle('')
    setDescription('')
  }

  const fetchTasks = async () => {
    const { error, data } = await supabase.from("tasks").select("*").order("created_at", { ascending: true });
    if (error) {
      console.log("fetch error:", error);
      return;
    }
    setTasks(data)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const { error } = await supabase.from("tasks").insert({ title, description }).single();
    if (error) {
      console.log("insert error:", error);
    } else {
      resetForm()
      fetchTasks();
    }
  }

  async function deleteTask(id: number) {
    const { error } = await supabase.from("tasks").delete().eq("id", id)
    if (error) {
      console.log("delete error:", error);
    } else {
      fetchTasks();
    }
  }

  // Updates the row in local state as the user types; nothing is saved until Submit.
  function changeTask(id: number, field: 'title' | 'description', value: string) {
    setTasks((prev) => prev.map((task) => (task.id === id ? { ...task, [field]: value } : task)))
  }

  async function submitTask(task: Task) {
    if (!task.title.trim()) return
    const { error } = await supabase
      .from("tasks")
      .update({ title: task.title.trim(), description: task.description.trim() })
      .eq("id", task.id)
    if (error) {
      console.log("update error:", error);
    } else {
      fetchTasks();
    }
  }

  useEffect(() => {
    fetchTasks()
  }, [])

  return (
    <main className="task-manager">
      <h1>Task Manager</h1>

      <form className="task-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <textarea
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
        <div className="form-actions">
          <button type="submit" className="btn primary">
            Add Task
          </button>
        </div>
      </form>

      <table className="task-table">
        <thead>
          <tr>
            <th>Title</th>
            <th>Description</th>
            <th>Edit</th>
            <th>Delete</th>
          </tr>
        </thead>
        <tbody>
          {tasks.length === 0 ? (
            <tr>
              <td colSpan={4} className="empty">
                No tasks yet. Add one above.
              </td>
            </tr>
          ) : (
            tasks.map((task) => (
              <tr key={task.id}>
                <td>
                  <input
                    type="text"
                    className="cell-input"
                    value={task.title}
                    onChange={(e) => changeTask(task.id, 'title', e.target.value)}
                  />
                </td>
                <td>
                  <textarea
                    className="cell-input"
                    value={task.description}
                    onChange={(e) => changeTask(task.id, 'description', e.target.value)}
                    rows={2}
                  />
                </td>
                <td>
                  <button type="button" className="btn primary" onClick={() => submitTask(task)}>
                    Submit
                  </button>
                </td>
                <td>
                  <button type="button" className="btn danger" onClick={() => deleteTask(task.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </main>
  )
}

export default App
