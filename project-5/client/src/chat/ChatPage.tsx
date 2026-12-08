import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Alert,
  Avatar,
  AvatarGroup,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import Edit from "@mui/icons-material/Edit";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../supabase";
import { useRooms } from "./useRooms";
import { useChatRoom, type LiveStatus } from "./useChatRoom";
import MessageList from "./MessageList";
import Composer from "./Composer";
import { colorFor, displayNameOf, initials } from "./realtime";

const ROOM_KEY = "chat.roomId";

/** Lowercase slug: letters, digits and single dashes (same rule as the API). */
const toSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-/, "")
    .slice(0, 32);

const STATUS: Record<LiveStatus, { label: string; color: "success" | "default" | "warning" }> = {
  live: { label: "Live", color: "success" },
  connecting: { label: "Connecting…", color: "default" },
  offline: { label: "Reconnecting…", color: "warning" },
};

function typingText(names: string[]) {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

export default function ChatPage() {
  const { user } = useAuth();
  const me = useMemo(() => ({ userId: user?.id ?? "", name: displayNameOf(user) }), [user]);
  const { rooms, loading: roomsLoading, error: roomsError, createRoom } = useRooms();
  const [roomId, setRoomId] = useState<number | null>(() => Number(localStorage.getItem(ROOM_KEY)) || null);
  const [toast, setToast] = useState<string | null>(null);
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);

  // Fall back to the first room if none is chosen or the saved one no longer exists.
  useEffect(() => {
    if (rooms.length && !rooms.some((r) => r.id === roomId)) setRoomId(rooms[0]!.id);
  }, [rooms, roomId]);
  useEffect(() => {
    if (roomId) localStorage.setItem(ROOM_KEY, String(roomId));
  }, [roomId]);

  const room = rooms.find((r) => r.id === roomId) ?? null;
  const chat = useChatRoom(room?.id ?? null, me);

  const handleDelete = async (id: number) => {
    try {
      await chat.remove(id);
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    }
  };

  const roomList = (
    <List dense disablePadding>
      {rooms.map((r) => (
        <ListItemButton key={r.id} selected={r.id === roomId} onClick={() => setRoomId(r.id)} sx={{ borderRadius: 1 }}>
          <ListItemText primary={`# ${r.name}`} slotProps={{ primary: { noWrap: true } }} />
        </ListItemButton>
      ))}
    </List>
  );

  return (
    <Box sx={{ height: { xs: "calc(100dvh - 57px)", sm: "calc(100dvh - 65px)" }, display: "flex", p: { xs: 0, md: 2 }, gap: 2 }}>
      {/* Sidebar (desktop) */}
      <Paper
        variant="outlined"
        sx={{ width: 260, flexShrink: 0, display: { xs: "none", md: "flex" }, flexDirection: "column", p: 1.5 }}
      >
        <Box sx={{ display: "flex", alignItems: "center", mb: 1, pl: 1 }}>
          <Typography variant="overline" sx={{ flex: 1 }} color="text.secondary">
            Rooms
          </Typography>
          <Tooltip title="New room">
            <IconButton size="small" onClick={() => setNewRoomOpen(true)} aria-label="New room">
              <Add fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        <Box sx={{ flex: 1, overflowY: "auto" }}>
          {roomsLoading ? <CircularProgress size={20} sx={{ m: 2 }} /> : roomList}
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, pt: 1.5, borderTop: 1, borderColor: "divider" }}>
          <Avatar sx={{ width: 30, height: 30, fontSize: 12, bgcolor: colorFor(me.userId) }}>{initials(me.name)}</Avatar>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="caption" color="text.secondary" display="block">
              You appear as
            </Typography>
            <Typography variant="body2" fontWeight={600} noWrap title={me.name}>
              {me.name}
            </Typography>
          </Box>
          <Tooltip title="Change display name">
            <IconButton size="small" onClick={() => setNameOpen(true)} aria-label="Change display name">
              <Edit fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Paper>

      {/* Conversation */}
      <Paper
        variant="outlined"
        sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", borderRadius: { xs: 0, md: 1 } }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, py: 1.25, borderBottom: 1, borderColor: "divider" }}>
          {/* Room picker (mobile) */}
          <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center", gap: 0.5, flex: 1, minWidth: 0 }}>
            <Select
              size="small"
              value={roomId ?? ""}
              onChange={(e) => setRoomId(Number(e.target.value))}
              sx={{ minWidth: 0, flex: 1, maxWidth: 220 }}
              inputProps={{ "aria-label": "Room" }}
            >
              {rooms.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  # {r.name}
                </MenuItem>
              ))}
            </Select>
            <IconButton size="small" onClick={() => setNewRoomOpen(true)} aria-label="New room">
              <Add fontSize="small" />
            </IconButton>
            <IconButton size="small" onClick={() => setNameOpen(true)} aria-label="Change display name">
              <Edit fontSize="small" />
            </IconButton>
          </Box>
          <Typography variant="h6" fontWeight={700} noWrap sx={{ flex: 1, display: { xs: "none", md: "block" } }}>
            {room ? `# ${room.name}` : "Chat"}
          </Typography>
          {room && (
            <>
              <Tooltip title={chat.online.map((u) => u.name).join(", ") || "Nobody else here"}>
                <AvatarGroup max={4} sx={{ "& .MuiAvatar-root": { width: 26, height: 26, fontSize: 11 } }}>
                  {chat.online.map((u) => (
                    <Avatar key={u.userId} sx={{ bgcolor: colorFor(u.userId) }} alt={u.name}>
                      {initials(u.name)}
                    </Avatar>
                  ))}
                </AvatarGroup>
              </Tooltip>
              <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
                {chat.online.length} online
              </Typography>
              <Chip size="small" variant="outlined" color={STATUS[chat.status].color} label={STATUS[chat.status].label} />
            </>
          )}
        </Box>

        {(roomsError || chat.error) && (
          <Alert severity="error" sx={{ m: 2 }}>
            {roomsError ?? chat.error}
          </Alert>
        )}

        {chat.loading && chat.messages.length === 0 ? (
          <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
            <CircularProgress />
          </Box>
        ) : room && chat.messages.length === 0 ? (
          <Box sx={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", p: 3 }}>
            <Box>
              <Typography variant="h6">Welcome to #{room.name}</Typography>
              <Typography color="text.secondary">No messages yet. Say hello!</Typography>
            </Box>
          </Box>
        ) : (
          <MessageList
            messages={chat.messages}
            myUserId={me.userId}
            hasMore={chat.hasMore}
            loadingOlder={chat.loadingOlder}
            onLoadOlder={() => void chat.loadOlder()}
            onDelete={(id) => void handleDelete(id)}
          />
        )}

        <Typography variant="caption" color="text.secondary" sx={{ px: { xs: 2, sm: 3 }, height: 20, fontStyle: "italic" }}>
          {typingText(chat.typingNames)}
        </Typography>
        {room && (
          <Composer
            key={room.id}
            roomName={room.name}
            onSend={chat.send}
            onTyping={chat.notifyTyping}
            onError={setToast}
          />
        )}
      </Paper>

      <NewRoomDialog
        open={newRoomOpen}
        onClose={() => setNewRoomOpen(false)}
        onCreate={async (name) => {
          const created = await createRoom(name);
          setRoomId(created.id);
          setNewRoomOpen(false);
        }}
      />
      <DisplayNameDialog open={nameOpen} current={me.name} onClose={() => setNameOpen(false)} onSaved={setToast} />
      <Snackbar
        open={toast !== null}
        autoHideDuration={3500}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}

function NewRoomDialog(props: { open: boolean; onClose: () => void; onCreate: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slug = name.replace(/-$/, "");
  const valid = slug.length >= 2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      await props.onCreate(slug);
      setName("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="xs">
      <form onSubmit={(e) => void submit(e)}>
        <DialogTitle>New room</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Room name"
            placeholder="sales-team"
            value={name}
            onChange={(e) => setName(toSlug(e.target.value))}
            error={Boolean(error)}
            helperText={error ?? "Lowercase letters, numbers and dashes. Everyone signed in can see it."}
            slotProps={{ input: { startAdornment: <Typography sx={{ mr: 0.5 }}>#</Typography> } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!valid || busy}>
            Create
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function DisplayNameDialog(props: {
  open: boolean;
  current: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(props.current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (props.open) {
      setName(props.current);
      setError(null);
    }
  }, [props.open, props.current]);

  const trimmed = name.trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    setBusy(true);
    try {
      // Stored in user_metadata. Refresh so the API's next token carries the new name.
      const { error: updateError } = await supabase.auth.updateUser({ data: { display_name: trimmed } });
      if (updateError) throw updateError;
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) throw refreshError;
      props.onSaved("Display name updated");
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="xs">
      <form onSubmit={(e) => void submit(e)}>
        <DialogTitle>Display name</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Shown to others in chat"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 40))}
            error={Boolean(error)}
            helperText={error ?? "Applies to new messages. Earlier messages keep the old name."}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!trimmed || busy}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
