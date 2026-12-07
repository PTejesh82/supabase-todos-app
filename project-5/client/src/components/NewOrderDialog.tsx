import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import { api, currency, type Product, type Region } from "../api";

const REGIONS: Region[] = ["NORTH", "SOUTH", "EAST", "WEST"];

interface Props {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onCreated: () => void;
}

export default function NewOrderDialog({ open, products, onClose, onCreated }: Props) {
  const [productId, setProductId] = useState<number | "">("");
  const [quantity, setQuantity] = useState(1);
  const [region, setRegion] = useState<Region>("NORTH");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const product = products.find((p) => p.id === productId);
  const valid = productId !== "" && Number.isInteger(quantity) && quantity >= 1 && quantity <= 100;

  const reset = () => {
    setProductId("");
    setQuantity(1);
    setRegion("NORTH");
    setError(null);
  };

  const submit = async () => {
    if (!valid) return;
    setSaving(true);
    setError(null);
    try {
      await api.createOrder({ productId: Number(productId), quantity, region });
      reset();
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>New order</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            select
            label="Product"
            value={productId}
            onChange={(e) => setProductId(Number(e.target.value))}
          >
            {products.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name} · {currency(p.price)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            type="number"
            label="Quantity"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            slotProps={{ htmlInput: { min: 1, max: 100 } }}
            error={!(quantity >= 1 && quantity <= 100)}
            helperText={product ? `Total: ${currency(product.price * quantity)}` : "1 – 100"}
          />
          <TextField select label="Region" value={region} onChange={(e) => setRegion(e.target.value as Region)}>
            {REGIONS.map((r) => (
              <MenuItem key={r} value={r}>
                {r}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={!valid || saving}>
          {saving ? "Saving…" : "Create"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
