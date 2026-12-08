import { useEffect, useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Container,
  Grid,
  IconButton,
  LinearProgress,
  Snackbar,
  Tab,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import Refresh from "@mui/icons-material/Refresh";
import AttachMoney from "@mui/icons-material/AttachMoney";
import ShoppingCart from "@mui/icons-material/ShoppingCart";
import Receipt from "@mui/icons-material/Receipt";
import Inventory2 from "@mui/icons-material/Inventory2";
import Logout from "@mui/icons-material/Logout";
import Key from "@mui/icons-material/Key";
import Shield from "@mui/icons-material/Shield";
import { api, currency } from "./api";
import { useAuth } from "./auth/AuthProvider";
import { useDashboardData } from "./useDashboardData";
import KpiCard from "./components/KpiCard";
import ChartCard from "./components/ChartCard";
import {
  CategoryBarChart,
  OrdersPerMonthChart,
  RegionPieChart,
  RevenueTrendChart,
  TopProductsChart,
} from "./components/Charts";
import RecentOrdersTable from "./components/RecentOrdersTable";
import NewOrderDialog from "./components/NewOrderDialog";
import ChatPage from "./chat/ChatPage";
import PasskeysDialog from "./auth/PasskeysDialog";
import MfaDialog from "./auth/MfaDialog";

type View = "dashboard" | "chat";
const viewFromHash = (): View => (window.location.hash === "#chat" ? "chat" : "dashboard");

export default function App() {
  const { user, signOut } = useAuth();
  // Phone-only users have no email
  const userLabel = user?.email || (user?.phone ? `+${user.phone}` : undefined);
  // The open tab lives in the URL (#chat) so refresh and back/forward keep it.
  const [view, setView] = useState<View>(viewFromHash);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const changeView = (v: View) => {
    window.location.hash = v === "chat" ? "chat" : "";
    setView(v);
  };
  const [months, setMonths] = useState(12);
  const { data, error, loading, reload } = useDashboardData(months, view === "dashboard");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [passkeysOpen, setPasskeysOpen] = useState(false);
  const [mfaOpen, setMfaOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const handleDelete = async (id: number) => {
    try {
      await api.deleteOrder(id);
      setToast(`Order #${id} deleted`);
      void reload();
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar position="sticky" color="default" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Toolbar sx={{ gap: 1 }}>
          <Typography variant="h6" fontWeight={700} sx={{ display: { xs: "none", sm: "block" } }}>
            Sales Dashboard
          </Typography>
          <Tabs value={view} onChange={(_, v: View) => changeView(v)} sx={{ flexGrow: 1, ml: { sm: 2 }, minHeight: 0 }}>
            <Tab value="dashboard" label="Dashboard" />
            <Tab value="chat" label="Chat" />
          </Tabs>
          {view === "dashboard" && (
            <>
              <Tooltip title="Refresh">
                <IconButton onClick={() => void reload()} aria-label="Refresh">
                  <Refresh />
                </IconButton>
              </Tooltip>
              <Button variant="contained" startIcon={<Add />} onClick={() => setDialogOpen(true)} disabled={!data}>
                New order
              </Button>
            </>
          )}
          <Typography
            variant="body2"
            color="text.secondary"
            noWrap
            sx={{ ml: 1, maxWidth: 220, display: { xs: "none", md: "block" } }}
            title={userLabel}
          >
            {userLabel}
          </Typography>
          <Tooltip title="Two-step verification">
            <IconButton onClick={() => setMfaOpen(true)} aria-label="Two-step verification">
              <Shield />
            </IconButton>
          </Tooltip>
          <Tooltip title="Passkeys">
            <IconButton onClick={() => setPasskeysOpen(true)} aria-label="Passkeys">
              <Key />
            </IconButton>
          </Tooltip>
          <Tooltip title="Sign out">
            <IconButton onClick={() => void signOut()} aria-label="Sign out">
              <Logout />
            </IconButton>
          </Tooltip>
        </Toolbar>
        {loading && view === "dashboard" && (
          <LinearProgress sx={{ position: "absolute", bottom: 0, left: 0, right: 0 }} />
        )}
      </AppBar>

      {view === "chat" ? (
        <ChatPage />
      ) : (
        <Container maxWidth="xl" sx={{ py: 3 }}>
          {error && (
            <Alert
              severity="error"
              sx={{ mb: 2 }}
              action={
                <Button color="inherit" size="small" onClick={() => void reload()}>
                  Retry
                </Button>
              }
            >
              Could not load dashboard: {error}. Is the server running on port 4000?
            </Alert>
          )}
  
          {data && (
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <KpiCard
                  label="Total revenue"
                  value={currency(data.summary.totalRevenue)}
                  hint="Completed orders"
                  icon={<AttachMoney />}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <KpiCard
                  label="Orders"
                  value={data.summary.totalOrders.toLocaleString()}
                  hint={`${data.summary.completedOrders.toLocaleString()} completed`}
                  icon={<ShoppingCart />}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <KpiCard
                  label="Avg. order value"
                  value={currency(data.summary.averageOrderValue)}
                  icon={<Receipt />}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <KpiCard label="Products" value={String(data.summary.productCount)} icon={<Inventory2 />} />
              </Grid>
  
              <Grid size={{ xs: 12, lg: 8 }}>
                <ChartCard
                  title="Revenue trend"
                  subtitle="Completed orders per month · current month is month-to-date"
                  action={
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      value={months}
                      onChange={(_, v) => v && setMonths(v)}
                      aria-label="Time range"
                    >
                      <ToggleButton value={6}>6M</ToggleButton>
                      <ToggleButton value={12}>12M</ToggleButton>
                    </ToggleButtonGroup>
                  }
                >
                  <RevenueTrendChart data={data.monthly} />
                </ChartCard>
              </Grid>
              <Grid size={{ xs: 12, lg: 4 }}>
                <ChartCard title="Revenue by region">
                  <RegionPieChart data={data.regions} />
                </ChartCard>
              </Grid>
  
              <Grid size={{ xs: 12, md: 6, lg: 4 }}>
                <ChartCard title="Revenue by category">
                  <CategoryBarChart data={data.categories} />
                </ChartCard>
              </Grid>
              <Grid size={{ xs: 12, md: 6, lg: 4 }}>
                <ChartCard title="Top 5 products">
                  <TopProductsChart data={data.topProducts} />
                </ChartCard>
              </Grid>
              <Grid size={{ xs: 12, lg: 4 }}>
                <ChartCard title="Orders per month">
                  <OrdersPerMonthChart data={data.monthly} />
                </ChartCard>
              </Grid>
  
              <Grid size={12}>
                <ChartCard title="Recent orders" subtitle={`${data.orders.total.toLocaleString()} orders in total`}>
                  <RecentOrdersTable orders={data.orders.items} onDelete={handleDelete} />
                </ChartCard>
              </Grid>
            </Grid>
          )}
        </Container>
      )}

      {data && (
        <NewOrderDialog
          open={dialogOpen}
          products={data.products}
          onClose={() => setDialogOpen(false)}
          onCreated={() => {
            setDialogOpen(false);
            setToast("Order created");
            void reload();
          }}
        />
      )}

      <PasskeysDialog open={passkeysOpen} onClose={() => setPasskeysOpen(false)} />
      <MfaDialog open={mfaOpen} onClose={() => setMfaOpen(false)} />

      <Snackbar
        open={toast !== null}
        autoHideDuration={3000}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}
