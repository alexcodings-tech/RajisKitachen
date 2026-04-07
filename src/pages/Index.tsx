import { AppLayout } from "@/components/layout/AppLayout";
import { ReceiptScanner } from "@/components/ocr/ReceiptScanner";
import { useAuth } from "@/hooks/useAuth";
import { useDashboardStats } from "@/hooks/useDashboardStats";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Receipt, Package, TrendingUp, AlertTriangle, Loader2, Clock } from "lucide-react";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";

interface RecentBill {
  id: string;
  supplier_name: string | null;
  total: number;
  bill_date: string | null;
  created_at: string;
  product_name: string | null;
}

interface LowStockItem {
  id: string;
  ingredient_name: string;
  quantity: number;
  unit: string;
  min_stock_threshold: number;
  product_name: string;
}

const Index = () => {
  const { user } = useAuth();
  const { billsScanned, totalIngredients, totalSpend, lowStockCount, isLoading } = useDashboardStats();
  const [recentBills, setRecentBills] = useState<RecentBill[]>([]);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);
  const [loadingBills, setLoadingBills] = useState(true);

  useEffect(() => {
    if (!user) {
      setRecentBills([]);
      setLowStockItems([]);
      setLoadingBills(false);
      return;
    }
    const fetchExtra = async () => {
      const [billsRes, stockRes] = await Promise.all([
        supabase
          .from("bills")
          .select("id, supplier_name, total, bill_date, created_at, products(name)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5),
        supabase
          .from("product_ingredients")
          .select("id, ingredient_name, quantity, unit, min_stock_threshold, products(name)")
          .eq("user_id", user.id),
      ]);

      if (billsRes.data) {
        setRecentBills(billsRes.data.map((b: any) => ({
          ...b,
          product_name: b.products?.name || "—",
        })));
      }

      if (stockRes.data) {
        const low = stockRes.data
          .filter((i: any) => Number(i.quantity) < Number(i.min_stock_threshold))
          .map((i: any) => ({
            id: i.id,
            ingredient_name: i.ingredient_name,
            quantity: i.quantity,
            unit: i.unit,
            min_stock_threshold: i.min_stock_threshold,
            product_name: (i as any).products?.name || "—",
          }));
        setLowStockItems(low);
      }
      setLoadingBills(false);
    };
    fetchExtra();
  }, [user]);

  const greeting = user?.email?.split("@")[0] || "User";

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Welcome Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Hello, {greeting}!
          </h1>
          <p className="text-muted-foreground">
            Manage your ingredient costs effortlessly with real-time insights.
          </p>
        </div>

        {/* Top Section: 2x2 Stat Cards (left) + Recent Bills (right) */}
        <div className="grid gap-6 grid-cols-1 lg:grid-cols-2">
          {/* Left: 2x2 Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card className="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800">
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">Total Ingredients</p>
                <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                  {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : totalIngredients}
                </p>
                <p className="text-xs text-emerald-600/70 dark:text-emerald-400/70 mt-1">In Inventory</p>
              </CardContent>
            </Card>

            <Card className="bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800">
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">Low Stock</p>
                <p className="text-3xl font-bold text-red-700 dark:text-red-300 mt-1">
                  {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : `${lowStockCount} Items`}
                </p>
                <p className="text-xs text-red-600/70 dark:text-red-400/70 mt-1">Need Attention</p>
              </CardContent>
            </Card>

            <Card className="bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800">
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">Bills Scanned</p>
                <p className="text-3xl font-bold text-amber-700 dark:text-amber-300 mt-1">
                  {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : billsScanned}
                </p>
                <p className="text-xs text-amber-600/70 dark:text-amber-400/70 mt-1">Total Receipts</p>
              </CardContent>
            </Card>

            <Card className="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">Total Spend</p>
                <p className="text-3xl font-bold text-blue-700 dark:text-blue-300 mt-1">
                  {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : `₹${totalSpend.toLocaleString()}`}
                </p>
                <p className="text-xs text-blue-600/70 dark:text-blue-400/70 mt-1">All Time</p>
              </CardContent>
            </Card>
          </div>

          {/* Right: Recent Bills */}
          <Card className="shadow-soft">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Clock className="h-5 w-5 text-primary" />
                Recent Bills
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!user ? (
                <div className="rounded-lg border border-border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead className="font-semibold">Product</TableHead>
                        <TableHead className="font-semibold">Date</TableHead>
                        <TableHead className="font-semibold text-right">Amount</TableHead>
                        <TableHead className="font-semibold text-center">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          <Receipt className="h-10 w-10 mx-auto mb-2 opacity-40" />
                          Log in to view your recent bills
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              ) : loadingBills ? (
                <div className="text-center py-8 text-muted-foreground">Loading...</div>
              ) : recentBills.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Receipt className="h-10 w-10 mx-auto mb-2 opacity-40" />
                  No recent bills yet
                </div>
              ) : (
                <div className="rounded-lg border border-border overflow-hidden overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead className="font-semibold">Product</TableHead>
                        <TableHead className="font-semibold">Date</TableHead>
                        <TableHead className="font-semibold text-right">Amount</TableHead>
                        <TableHead className="font-semibold text-center">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recentBills.map((bill) => (
                        <TableRow key={bill.id}>
                          <TableCell className="font-medium">{bill.product_name}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {bill.bill_date 
                              ? format(new Date(bill.bill_date), "dd/MM/yyyy")
                              : format(new Date(bill.created_at), "dd/MM/yyyy")}
                          </TableCell>
                          <TableCell className="text-right font-mono font-medium">
                            ₹{Number(bill.total).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="text-success border-success/30 bg-success/10">
                              Saved
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Low Stock Alerts */}
        {lowStockItems.length > 0 && (
          <Card className="shadow-soft">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-warning" />
                Low Stock Alerts
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {lowStockItems.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-destructive/5 border border-destructive/10"
                  >
                    <div className="h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center shrink-0">
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{item.ingredient_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.quantity.toFixed(1)} {item.unit} remaining · {item.product_name}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Receipt Scanner */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Receipt Scanner</h2>
          <ReceiptScanner />
        </section>
      </div>
    </AppLayout>
  );
};

export default Index;
