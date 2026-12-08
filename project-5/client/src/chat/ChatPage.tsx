import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Alert,
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import Edit from "@mui/icons-material/Edit";
import LockOutlined from "@mui/icons-material/LockOutlined";
import HourglassEmpty from "@mui/icons-material/HourglassEmpty";
import PersonAddAlt from "@mui/icons-material/PersonAddAlt";
import TimerOutlined from "@mui/icons-material/TimerOutlined";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../supabase";
import { canChatIn, chatApi, type ChatJoinRequest, type ChatRoom } from "../api";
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

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function typingText(names: string[]) {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

const TEMPORARY_HINT = "Temporary: messages aren't saved. They disappear when you refresh or leave the room.";

/** Small marker next to a room name: lock, pending, or the owner's request count. */
function RoomMarker({ room }: { room: ChatRoom }) {
  return (
    <>
      {room.temporary && (
        <Tooltip title={TEMPORARY_HINT}>
          <TimerOutlined fontSize="small" color="action" />
        </Tooltip>
      )}
      <AccessMarker room={room} />
    </>
  );
}

function AccessMarker({ room }: { room: ChatRoom }) {
  if (room.access === "owner" && room.pendingRequests > 0) {
    return (
      <Tooltip title={`${room.pendingRequests} join request${room.pendingRequests > 1 ? "s" : ""}`}>
        <Chip size="small" color="primary" label={room.pendingRequests} sx={{ height: 20 }} />
      </Tooltip>
    );
  }
  if (room.access === "pending") {
    return (
      <Tooltip title="Waiting for the owner's approval">
        <HourglassEmpty fontSize="small" color="action" />
      </Tooltip>
    );
  }
  if (room.access === "none" || room.access === "declined") {
    return (
      <Tooltip title="Ask to join to see messages">
        <LockOutlined fontSize="small" color="action" />
      </Tooltip>
    );
  }
  return null;
}

export default function ChatPage() {
  const { user } = useAuth();
  const me = useMemo(() => ({ userId: user?.id ?? "", name: displayNameOf(user) }), [user]);
  const [toast, setToast] = useState<string | null>(null);
  const { rooms, loading: roomsLoading, error: roomsError, createRoom, requestToJoin, reload } = useRooms(
    me.userId,
    setToast,
  );
  const [roomId, setRoomId] = useState<number | null>(() => Number(localStorage.getItem(ROOM_KEY)) || null);
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);

  // Fall back to the first room if none is chosen or the saved one no longer exists.
  useEffect(() => {
    if (rooms.length && !rooms.some((r) => r.id === roomId)) setRoomId(rooms[0]!.id);
  }, [rooms, roomId]);
  useEffect(() => {
    if (roomId) localStorage.setItem(ROOM_KEY, String(roomId));
  }, [roomId]);

  const room = rooms.find((r) => r.id === roomId) ?? null;
  const canChat = room ? canChatIn(room) : false;
  // Only load and subscribe to rooms the user may use; the server and Realtime refuse the rest.
  const chat = useChatRoom(room && canChat ? room.id : null, me, room?.temporary ?? false);

  const handleDelete = async (id: number) => {
    try {
      await chat.remove(id);
    } catch (e) {
      setToast(errorText(e));
    }
  };

  const roomList = (
    <List dense disablePadding>
      {rooms.map((r) => (
        <ListItemButton key={r.id} selected={r.id === roomId} onClick={() => setRoomId(r.id)} sx={{ borderRadius: 1, gap: 1 }}>
          <ListItemText
            primary={`# ${r.name}`}
            slotProps={{ primary: { noWrap: true, color: canChatIn(r) ? "text.primary" : "text.secondary" } }}
          />
          <RoomMarker room={r} />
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
                <MenuItem key={r.id} value={r.id} sx={{ gap: 1 }}>
                  # {r.name}
                  <RoomMarker room={r} />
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
          {room?.temporary && (
            <Tooltip title={TEMPORARY_HINT}>
              <Chip size="small" icon={<TimerOutlined />} label="Temporary" variant="outlined" />
            </Tooltip>
          )}
          {room?.access === "owner" && room.requiresApproval && (
            <Button
              size="small"
              variant={room.pendingRequests ? "contained" : "outlined"}
              startIcon={
                <Badge color="error" badgeContent={room.pendingRequests} max={99}>
                  <PersonAddAlt fontSize="small" />
                </Badge>
              }
              onClick={() => setRequestsOpen(true)}
            >
              Requests
            </Button>
          )}
          {room && canChat && (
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

        {room && !canChat ? (
          <JoinPanel room={room} onJoin={() => requestToJoin(room.id)} onError={setToast} />
        ) : chat.loading && chat.messages.length === 0 ? (
          <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
            <CircularProgress />
          </Box>
        ) : room && chat.messages.length === 0 ? (
          <Box sx={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", p: 3 }}>
            <Box>
              <Typography variant="h6">Welcome to #{room.name}</Typography>
              <Typography color="text.secondary">
                {room.temporary
                  ? "Messages here aren't saved. Only people with the room open see them, and they disappear when you refresh or leave."
                  : room.access === "owner" && room.requiresApproval
                    ? "Only people you approve can read and post here. Say hello!"
                    : "No messages yet. Say hello!"}
              </Typography>
            </Box>
          </Box>
        ) : (
          <MessageList
            messages={chat.messages}
            myUserId={me.userId}
            hasMore={chat.hasMore}
            loadingOlder={chat.loadingOlder}
            onLoadOlder={() => void chat.loadOlder()}
            onDelete={room?.temporary ? undefined : (id) => void handleDelete(id)}
          />
        )}

        {room && canChat && (
          <>
            <Typography variant="caption" color="text.secondary" sx={{ px: { xs: 2, sm: 3 }, height: 20, fontStyle: "italic" }}>
              {typingText(chat.typingNames)}
            </Typography>
            <Composer key={room.id} roomName={room.name} onSend={chat.send} onTyping={chat.notifyTyping} onError={setToast} />
          </>
        )}
      </Paper>

      <NewRoomDialog
        open={newRoomOpen}
        onClose={() => setNewRoomOpen(false)}
        onCreate={async (name, temporary) => {
          const created = await createRoom(name, temporary);
          setRoomId(created.id);
          setNewRoomOpen(false);
        }}
      />
      <DisplayNameDialog open={nameOpen} current={me.name} onClose={() => setNameOpen(false)} onSaved={setToast} />
      {room?.access === "owner" && (
        <JoinRequestsDialog
          room={room}
          open={requestsOpen}
          onClose={() => setRequestsOpen(false)}
          onDecided={(message) => {
            setToast(message);
            void reload();
          }}
        />
      )}
      <Snackbar
        open={toast !== null}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}

/** Shown instead of the messages in a room the user can't use yet. */
function JoinPanel({ room, onJoin, onError }: { room: ChatRoom; onJoin: () => Promise<void>; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    try {
      await onJoin();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", p: 3 }}>
      <Box sx={{ maxWidth: 380 }}>
        {room.access === "pending" ? (
          <>
            <HourglassEmpty sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography variant="h6" sx={{ mt: 1 }}>
              Request sent
            </Typography>
            <Typography color="text.secondary">
              The owner of #{room.name} needs to approve it. This page updates by itself when they do.
            </Typography>
          </>
        ) : (
          <>
            <LockOutlined sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography variant="h6" sx={{ mt: 1 }}>
              #{room.name} is members only
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              {room.access === "declined"
                ? "The owner declined your last request. You can ask again."
                : "Ask to join. The owner approves each request before you can read or send messages."}
            </Typography>
            <Button variant="contained" startIcon={<PersonAddAlt />} onClick={() => void join()} disabled={busy}>
              {room.access === "declined" ? "Ask again" : "Request to join"}
            </Button>
          </>
        )}
      </Box>
    </Box>
  );
}

/** Owner's list of pending join requests, with approve/decline. Refreshes as requests arrive. */
function JoinRequestsDialog(props: {
  room: ChatRoom;
  open: boolean;
  onClose: () => void;
  onDecided: (message: string) => void;
}) {
  const { room, open } = props;
  const [requests, setRequests] = useState<ChatJoinRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyUser, setBusyUser] = useState<string | null>(null);

  // Load when opened, and again whenever the live pending count changes.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    chatApi
      .joinRequests(room.id)
      .then((r) => !cancelled && (setRequests(r), setError(null)))
      .catch((e) => !cancelled && setError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [open, room.id, room.pendingRequests]);

  const decide = async (req: ChatJoinRequest, approve: boolean) => {
    setBusyUser(req.userId);
    try {
      await (approve ? chatApi.approve(room.id, req.userId) : chatApi.decline(room.id, req.userId));
      setRequests((prev) => prev?.filter((r) => r.userId !== req.userId) ?? null);
      props.onDecided(approve ? `${req.name} can now chat in #${room.name}` : `Declined ${req.name}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <Dialog open={open} onClose={props.onClose} fullWidth maxWidth="xs">
      <DialogTitle>Join requests for #{room.name}</DialogTitle>
      <DialogContent dividers>
        {error && (
          <Alert severity="error" sx={{ mb: 1 }}>
            {error}
          </Alert>
        )}
        {requests === null ? (
          <CircularProgress size={24} />
        ) : requests.length === 0 ? (
          <Typography color="text.secondary">No requests waiting.</Typography>
        ) : (
          <List disablePadding>
            {requests.map((r) => (
              <ListItem
                key={r.userId}
                disableGutters
                secondaryAction={
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Button size="small" onClick={() => void decide(r, false)} disabled={busyUser === r.userId}>
                      Decline
                    </Button>
                    <Button size="small" variant="contained" onClick={() => void decide(r, true)} disabled={busyUser === r.userId}>
                      Approve
                    </Button>
                  </Box>
                }
              >
                <Avatar sx={{ width: 32, height: 32, fontSize: 13, mr: 1.5, bgcolor: colorFor(r.userId) }}>{initials(r.name)}</Avatar>
                <ListItemText
                  primary={r.name}
                  secondary={new Date(r.requestedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  sx={{ pr: 18 }}
                />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function NewRoomDialog(props: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, temporary: boolean) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [temporary, setTemporary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slug = name.replace(/-$/, "");
  const valid = slug.length >= 2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      await props.onCreate(slug, temporary);
      setName("");
      setTemporary(false);
      setError(null);
    } catch (err) {
      setError(errorText(err));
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
            helperText={
              error ??
              "Lowercase letters, numbers and dashes. Everyone sees the room and can ask to join; you approve who gets in."
            }
            slotProps={{ input: { startAdornment: <Typography sx={{ mr: 0.5 }}>#</Typography> } }}
          />
          <FormControlLabel
            sx={{ mt: 1, alignItems: "flex-start" }}
            control={<Switch checked={temporary} onChange={(e) => setTemporary(e.target.checked)} sx={{ mt: -0.5 }} />}
            label={
              <Box>
                <Typography variant="body2">Temporary messages</Typography>
                <Typography variant="caption" color="text.secondary">
                  Nothing is saved. Only people with the room open see messages, and they disappear on refresh.
                  Can't be changed later.
                </Typography>
              </Box>
            }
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
      setError(errorText(err));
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
            helperText={error ?? "Applies to new messages and join requests. Earlier messages keep the old name."}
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
