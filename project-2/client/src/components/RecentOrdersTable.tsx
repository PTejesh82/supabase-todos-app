import { Chip, IconButton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip } from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import { currency, type Order, type OrderStatus } from "../api";

const statusColor: Record<OrderStatus, "success" | "warning" | "default"> = {
  COMPLETED: "success",
  PENDING: "warning",
  CANCELLED: "default",
};

interface Props {
  orders: Order[];
  onDelete: (id: number) => void;
}

export default function RecentOrdersTable({ orders, onDelete }: Props) {
  return (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>#</TableCell>
            <TableCell>Product</TableCell>
            <TableCell align="right">Qty</TableCell>
            <TableCell align="right">Total</TableCell>
            <TableCell>Region</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Date</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id} hover>
              <TableCell>{o.id}</TableCell>
              <TableCell>{o.productName}</TableCell>
              <TableCell align="right">{o.quantity}</TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                {currency(o.total)}
              </TableCell>
              <TableCell>{o.region}</TableCell>
              <TableCell>
                <Chip size="small" label={o.status} color={statusColor[o.status]} variant="outlined" />
              </TableCell>
              <TableCell>{new Date(o.orderedAt).toLocaleDateString()}</TableCell>
              <TableCell align="right" padding="checkbox">
                <Tooltip title="Delete order">
                  <IconButton size="small" aria-label={`Delete order ${o.id}`} onClick={() => onDelete(o.id)}>
                    <DeleteOutline fontSize="small" />
                  </IconButton>
                </Tooltip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
