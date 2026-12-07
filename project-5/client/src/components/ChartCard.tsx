import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@mui/material";

interface Props {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}

export default function ChartCard({ title, subtitle, action, children }: Props) {
  return (
    <Card variant="outlined" sx={{ height: "100%" }}>
      <CardHeader
        title={title}
        subheader={subtitle}
        action={action}
        slotProps={{ title: { variant: "subtitle1", fontWeight: 600 }, subheader: { variant: "body2" } }}
        sx={{ pb: 0 }}
      />
      <CardContent>{children}</CardContent>
    </Card>
  );
}
