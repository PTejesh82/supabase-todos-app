import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import './TaskManager.css'
import { supabase } from '../supabase-client'
import type { Session } from '@supabase/supabase-js'

type Task = {
  id: number
  title: string
  description: string
  image_url: string | null
}

function TaskManager({ session }: { session: Session }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [taskImage, setTaskImage] = useState<File | null>(null)
  // The task waiting for delete confirmation, and whether to remove its image too.
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)
  const [deleteImageToo, setDeleteImageToo] = useState(true)
  function resetForm() {
    setTitle('')
    setDescription('')
    clearImage()
  }

  function handleImageChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      setTaskImage(e.target.files[0])
    }
  }

  function clearImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImageFile(null)
    setImagePreview(null)
    setTaskImage(null)
    // A file input can't be cleared through state, so reset the element itself.
    if (fileInputRef.current) fileInputRef.current.value = ''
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

    let imageUrl: string | null = null;

    if (taskImage) {
      imageUrl = await uploadImage(taskImage)
    }
    const { error, data } = await supabase
      .from("tasks")
      .insert({ title, description, email: session.user.email, image_url: imageUrl })
      .select()
      .single();

    if (error) {
      console.log("insert error:", error);
      return;
    } else {
      resetForm()
      setTasks((prev) => [...prev, data])
    }
  }

  const uploadImage = async (file: File): Promise<string | null> => {
    const filePath = `${file.name}-${Date.now()}`;

    const { error } = await supabase.storage
      .from("tasks-images")
      .upload(filePath, file);

    if (error) {
      console.log('file upload error', error);
      return null
    }
    const { data } = await supabase.storage.from("tasks-images").getPublicUrl(filePath);
    return data.publicUrl;
  }
  // Public URLs look like .../storage/v1/object/public/tasks-images/<path>; return <path>.
  function storagePathFromUrl(url: string): string | null {
    const marker = "/object/public/tasks-images/";
    const index = url.indexOf(marker);
    if (index === -1) return null;
    return decodeURIComponent(url.slice(index + marker.length));
  }

  function askDelete(task: Task) {
    setDeleteImageToo(true)
    setPendingDelete(task)
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const task = pendingDelete

    const { error } = await supabase.from("tasks").delete().eq("id", task.id)
    if (error) {
      console.log("delete error:", error);
      return;
    }

    if (deleteImageToo && task.image_url) {
      const path = storagePathFromUrl(task.image_url)
      if (path) {
        const { data: removed, error: storageError } = await supabase.storage.from("tasks-images").remove([path])
        if (storageError) {
          console.log("image delete error:", storageError);
        } else if (!removed || removed.length === 0) {
          // Storage returns no error when RLS blocks the delete or the path doesn't exist;
          // it just removes nothing. Needs SELECT + DELETE policies on storage.objects.
          console.warn("image not deleted (blocked by storage policies or path not found):", path);
        }
      } else {
        console.warn("could not get a storage path from image_url:", task.image_url);
      }
    }

    setPendingDelete(null)
    fetchTasks();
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
    }
  }

  useEffect(() => {
    fetchTasks()
  }, [])

  useEffect(() => {
    const channel = supabase.channel('test-channel');
    channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "tasks" }, (payload) => {
      const newTask = payload.new as Task;
      // handleSubmit already added this tab's own inserts, so skip rows we have.
      setTasks((prev) => (prev.some((t) => t.id === newTask.id) ? prev : [...prev, newTask]))
    }).subscribe((status) => {
      console.log("subscription: ", status);
    })

    // Remove the channel on unmount (and between StrictMode's double run),
    // so the next run creates a fresh channel instead of reusing a subscribed one.
    return () => {
      supabase.removeChannel(channel)
    }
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
        <div className="image-picker">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageChange}
          />
          {imagePreview && (
            <div className="image-preview">
              <img src={imagePreview} alt={imageFile?.name ?? 'Selected image'} />
              <button type="button" className="btn" onClick={clearImage}>
                Remove
              </button>
            </div>
          )}
        </div>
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
            <th>Image</th>
            <th>Edit</th>
            <th>Delete</th>
          </tr>
        </thead>
        <tbody>
          {tasks.length === 0 ? (
            <tr>
              <td colSpan={5} className="empty">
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
                  {task.image_url ? (
                    <a href={task.image_url} target="_blank" rel="noreferrer">
                      <img className="task-image" src={task.image_url} alt={task.title} />
                    </a>
                  ) : (
                    <span className="no-image">—</span>
                  )}
                </td>
                <td>
                  <button type="button" className="btn primary" onClick={() => submitTask(task)}>
                    Submit
                  </button>
                </td>
                <td>
                  <button type="button" className="btn danger" onClick={() => askDelete(task)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {pendingDelete && (
        <div className="modal-backdrop" onClick={() => setPendingDelete(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-title">Delete task?</h2>
            <p>
              “{pendingDelete.title}” will be permanently deleted.
            </p>
            {pendingDelete.image_url && (
              <label className="modal-checkbox">
                <input
                  type="checkbox"
                  checked={deleteImageToo}
                  onChange={(e) => setDeleteImageToo(e.target.checked)}
                />
                Also delete its image from Supabase Storage
              </label>
            )}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button type="button" className="btn danger" onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

export default TaskManager
