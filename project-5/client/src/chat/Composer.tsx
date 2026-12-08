import { useState, type KeyboardEvent } from "react";
import { Box, IconButton, TextField, Tooltip, Typography } from "@mui/material";
import Send from "@mui/icons-material/Send";

const MAX = 2000;

interface Props {
  roomName: string;
  disabled?: boolean;
  /** Rejects on failure; the text is kept so nothing is lost. */
  onSend: (body: string) => Promise<void>;
  onTyping: () => void;
  onError: (message: string) => void;
}

/** Enter sends, Shift+Enter adds a new line. */
export default function Composer({ roomName, disabled, onSend, onTyping, onError }: Props) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const trimmed = text.trim();
  const tooLong = text.length > MAX;

  const submit = async () => {
    if (!trimmed || tooLong || sending) return;
    setSending(true);
    try {
      await onSend(trimmed);
      setText("");
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <Box sx={{ px: { xs: 1.5, sm: 2.5 }, pb: 2 }}>
      <Box sx={{ display: "flex", gap: 1, alignItems: "flex-end" }}>
        <TextField
          fullWidth
          multiline
          maxRows={6}
          size="small"
          placeholder={`Message #${roomName}`}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim()) onTyping();
          }}
          onKeyDown={onKeyDown}
          error={tooLong}
          slotProps={{ htmlInput: { "aria-label": `Message #${roomName}` } }}
        />
        <Tooltip title="Send (Enter)">
          <span>
            <IconButton
              color="primary"
              aria-label="Send message"
              onClick={() => void submit()}
              disabled={disabled || sending || !trimmed || tooLong}
            >
              <Send />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      {text.length > MAX - 200 && (
        <Typography variant="caption" color={tooLong ? "error" : "text.secondary"} sx={{ ml: 1 }}>
          {text.length} / {MAX}
        </Typography>
      )}
    </Box>
  );
}
