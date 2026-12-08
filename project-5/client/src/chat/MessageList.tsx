import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar, Box, Button, Chip, CircularProgress, Divider, IconButton, Tooltip, Typography } from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import type { ChatMessage } from "../api";
import { colorFor, initials } from "./realtime";

interface Props {
  messages: ChatMessage[];
  myUserId: string;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  /** Omit to hide the delete button (temporary rooms: nothing is stored to delete). */
  onDelete?: (id: number) => void;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export default function MessageList({ messages, myUserId, hasMore, loadingOlder, onLoadOlder, onDelete }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prev = useRef({ firstId: 0, lastId: 0, height: 0 });
  const [unseen, setUnseen] = useState(0);

  const scrollToBottom = (smooth = false) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  // Keep the view where the user expects it when messages change.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstId = messages[0]?.id ?? 0;
    const last = messages.at(-1);
    const p = prev.current;

    if (p.firstId && firstId < p.firstId && last?.id === p.lastId) {
      // Older messages were prepended: keep the same message under the reader's eyes.
      el.scrollTop += el.scrollHeight - p.height;
    } else if (last && last.id !== p.lastId) {
      if (!p.lastId || atBottom.current || last.userId === myUserId) {
        scrollToBottom(Boolean(p.lastId));
        setUnseen(0);
      } else {
        setUnseen((n) => n + 1);
      }
    }
    prev.current = { firstId, lastId: last?.id ?? 0, height: el.scrollHeight };
  }, [messages, myUserId]);

  // Reset when the list is cleared (room switch).
  useEffect(() => {
    if (messages.length === 0) {
      prev.current = { firstId: 0, lastId: 0, height: 0 };
      atBottom.current = true;
      setUnseen(0);
    }
  }, [messages.length]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (atBottom.current && unseen) setUnseen(0);
    prev.current.height = el.scrollHeight;
  };

  return (
    <Box sx={{ position: "relative", flex: 1, minHeight: 0 }}>
      <Box
        ref={scrollRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Messages"
        sx={{ height: "100%", overflowY: "auto", px: { xs: 1.5, sm: 2.5 }, py: 2 }}
      >
        {hasMore && (
          <Box sx={{ textAlign: "center", mb: 2 }}>
            <Button size="small" onClick={onLoadOlder} disabled={loadingOlder}>
              {loadingOlder ? <CircularProgress size={16} /> : "Load older messages"}
            </Button>
          </Box>
        )}

        {messages.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || dayLabel(before.createdAt) !== dayLabel(m.createdAt);
          const grouped =
            !newDay &&
            before.userId === m.userId &&
            new Date(m.createdAt).getTime() - new Date(before.createdAt).getTime() < GROUP_WINDOW_MS;
          const mine = m.userId === myUserId;

          return (
            <Fragment key={m.id}>
              {newDay && (
                <Divider sx={{ my: 2 }}>
                  <Chip size="small" label={dayLabel(m.createdAt)} />
                </Divider>
              )}
              <Box
                sx={{
                  display: "flex",
                  gap: 1.5,
                  mt: grouped ? 0.25 : 1.5,
                  px: 1,
                  py: 0.25,
                  borderRadius: 1,
                  "&:hover": { bgcolor: "action.hover" },
                  "&:hover .msg-actions, &:focus-within .msg-actions": { opacity: 1 },
                }}
              >
                <Box sx={{ width: 36, flexShrink: 0 }}>
                  {!grouped && (
                    <Avatar sx={{ width: 36, height: 36, fontSize: 14, bgcolor: colorFor(m.userId) }}>
                      {initials(m.authorName)}
                    </Avatar>
                  )}
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  {!grouped && (
                    <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                      <Typography variant="subtitle2" fontWeight={700} color={mine ? "primary" : "text.primary"}>
                        {m.authorName}
                        {mine && " (you)"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {time(m.createdAt)}
                      </Typography>
                    </Box>
                  )}
                  <Typography
                    variant="body2"
                    title={grouped ? time(m.createdAt) : undefined}
                    sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {m.body}
                  </Typography>
                </Box>
                {mine && onDelete && (
                  <Box className="msg-actions" sx={{ opacity: 0, transition: "opacity .15s", alignSelf: "center" }}>
                    <Tooltip title="Delete message">
                      <IconButton size="small" aria-label="Delete message" onClick={() => onDelete(m.id)}>
                        <DeleteOutline fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                )}
              </Box>
            </Fragment>
          );
        })}
      </Box>

      {unseen > 0 && (
        <Chip
          color="primary"
          icon={<KeyboardArrowDown />}
          label={`${unseen} new message${unseen > 1 ? "s" : ""}`}
          onClick={() => {
            scrollToBottom(true);
            setUnseen(0);
          }}
          sx={{ position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)", boxShadow: 3 }}
        />
      )}
    </Box>
  );
}
