import { useState, useEffect } from "react";
import { Package, AlertTriangle, Search, Factory } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { convertUnit, formatQuantity } from "@/lib/unitConversion";

interface InventoryItem {
  id: string;
  product_id: string;
  product_name: string;
  ingredient_name: string;
  quantity: number;
  unit: string;
  total_cost: number;
  min_stock_threshold: number;
  total_purchased: number;
}

interface RecipeItem {
  product_id: string;
  product_name: string;
  ingredient_name: string;
  quantity_required: number;
  unit: string;
}

interface ProductReadiness {
  product_id: string;
  product_name: string;
  canProduce: boolean;
  insufficientIngredients: {
    ingredient_name: string;
    needed: number;
    available: number;
    unit: string;
  }[];
}

const Inventory = () => {
  const { user } = useAuth();
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      if (!user) {
        setInventory([]);
        setRecipes([]);
        setIsLoading(false);
        return;
      }

      try {
        // Fetch inventory and recipes in parallel
        const [invResult, recipeResult] = await Promise.all([
          supabase
            .from("product_ingredients")
            .select(`
              id,
              product_id,
              ingredient_name,
              quantity,
              unit,
              total_cost,
              min_stock_threshold,
              total_purchased,
              products!inner(name)
            `)
            .eq("user_id", user.id)
            .order("ingredient_name"),
          supabase
            .from("product_recipes")
            .select(`
              product_id,
              ingredient_name,
              quantity_required,
              unit,
              products!inner(name)
            `)
            .eq("user_id", user.id),
        ]);

        if (invResult.error) throw invResult.error;
        if (recipeResult.error) throw recipeResult.error;

        setInventory(
          (invResult.data || []).map((item: any) => ({
            id: item.id,
            product_id: item.product_id,
            product_name: item.products.name,
            ingredient_name: item.ingredient_name,
            quantity: item.quantity,
            unit: item.unit,
            total_cost: item.total_cost,
            min_stock_threshold: item.min_stock_threshold,
            total_purchased: Number(item.total_purchased) || 0,
          }))
        );

        setRecipes(
          (recipeResult.data || []).map((r: any) => ({
            product_id: r.product_id,
            product_name: r.products.name,
            ingredient_name: r.ingredient_name,
            quantity_required: r.quantity_required,
            unit: r.unit,
          }))
        );
      } catch (error) {
        console.error("Error fetching inventory:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [user]);

  // Calculate production readiness per product
  const productReadiness: ProductReadiness[] = (() => {
    // Group recipes by product
    const productMap = new Map<string, RecipeItem[]>();
    recipes.forEach((r) => {
      const list = productMap.get(r.product_id) || [];
      list.push(r);
      productMap.set(r.product_id, list);
    });

    const results: ProductReadiness[] = [];
    productMap.forEach((recipeItems, productId) => {
      const insufficient: ProductReadiness["insufficientIngredients"] = [];
      const productName = recipeItems[0]?.product_name || "";

      recipeItems.forEach((recipe) => {
        const stock = inventory.find(
          (i) => i.product_id === productId && i.ingredient_name === recipe.ingredient_name
        );
        const availableInStockUnit = stock?.quantity || 0;
        const stockUnit = stock?.unit || "kg";
        
        let availableInRecipeUnit = availableInStockUnit;
        if (stockUnit !== recipe.unit) {
          const converted = convertUnit(availableInStockUnit, stockUnit, recipe.unit);
          if (converted !== null) {
            availableInRecipeUnit = converted;
          } else {
            availableInRecipeUnit = 0; // Incompatible units
          }
        }

        if (availableInRecipeUnit < recipe.quantity_required) {
          insufficient.push({
            ingredient_name: recipe.ingredient_name,
            needed: recipe.quantity_required,
            available: availableInRecipeUnit,
            unit: recipe.unit,
          });
        }
      });

      if (insufficient.length > 0) {
        results.push({
          product_id: productId,
          product_name: productName,
          canProduce: false,
          insufficientIngredients: insufficient,
        });
      }
    });

    return results;
  })();

  const filteredInventory = inventory.filter(
    (item) =>
      item.ingredient_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.product_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const lowStockItems = filteredInventory.filter((item) => {
    if (item.total_purchased > 0) {
      return item.quantity < item.total_purchased * 0.35;
    }
    return item.quantity < item.min_stock_threshold;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-foreground">Inventory</h1>
          <p className="text-muted-foreground">
            Track ingredient stock levels by product
          </p>
        </div>

        {/* Production Readiness Alert */}
        {productReadiness.length > 0 && (
          <Card className="border-destructive/50 bg-destructive/5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-destructive text-base">
                <Factory className="h-5 w-5" />
                Cannot Produce — Insufficient Ingredients
              </CardTitle>
              <CardDescription className="text-destructive/70">
                The following products don't have enough stock to produce even 1 unit
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {productReadiness.map((pr) => (
                <div key={pr.product_id} className="space-y-2">
                  <p className="font-semibold text-sm text-foreground">{pr.product_name}</p>
                  <div className="rounded-md border border-destructive/20 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-destructive/5 hover:bg-destructive/5">
                          <TableHead className="text-xs font-semibold">Ingredient</TableHead>
                          <TableHead className="text-xs font-semibold text-right">Required (1 unit)</TableHead>
                          <TableHead className="text-xs font-semibold text-right">Available</TableHead>
                          <TableHead className="text-xs font-semibold text-right">Deficit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pr.insufficientIngredients.map((ing, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="text-sm">{ing.ingredient_name}</TableCell>
                            <TableCell className="text-right font-mono text-sm">
                              {ing.needed.toFixed(2)} {ing.unit}
                            </TableCell>
                            <TableCell className="text-right font-mono text-sm">
                              {ing.available.toFixed(2)} {ing.unit}
                            </TableCell>
                            <TableCell className="text-right font-mono text-sm text-destructive">
                              -{(ing.needed - ing.available).toFixed(2)} {ing.unit}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Low Stock Alert */}
        {lowStockItems.length > 0 && (
          <Card className="border-warning/50 bg-warning/5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-warning">
                <AlertTriangle className="h-5 w-5" />
                Low Stock Alert
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {lowStockItems.map((item) => (
                  <Badge
                    key={item.id}
                    variant="outline"
                    className="border-warning text-warning"
                  >
                    {item.ingredient_name} ({item.product_name}) - {item.quantity} {item.unit}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Inventory Table */}
        <Card className="shadow-card">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5 text-primary" />
                  Product Ingredients
                </CardTitle>
                <CardDescription>
                  {filteredInventory.length} ingredient(s) across all products
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search ingredients..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="text-center py-12 text-muted-foreground">
                Loading inventory...
              </div>
            ) : filteredInventory.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-border rounded-lg bg-muted/30">
                <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">
                  {searchQuery
                    ? "No ingredients match your search"
                    : "No ingredients in inventory yet. Scan a bill to add ingredients."}
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-table-header hover:bg-table-header">
                      <TableHead className="font-semibold">Product</TableHead>
                      <TableHead className="font-semibold">Ingredient</TableHead>
                      <TableHead className="font-semibold text-right">Quantity</TableHead>
                      <TableHead className="font-semibold text-right">Total Cost (₹)</TableHead>
                      <TableHead className="font-semibold text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredInventory.map((item) => {
                      const isLowStock = item.total_purchased > 0
                        ? item.quantity < item.total_purchased * 0.35
                        : item.quantity < item.min_stock_threshold;

                      // Check if this ingredient is insufficient for its product recipe
                      const recipeReq = recipes.find(
                        (r) => r.product_id === item.product_id && r.ingredient_name === item.ingredient_name
                      );
                      
                      let isInsufficientForProduction = false;
                      if (recipeReq) {
                        let availableInRecipeUnit = item.quantity;
                        if (item.unit !== recipeReq.unit) {
                          const converted = convertUnit(item.quantity, item.unit, recipeReq.unit);
                          if (converted !== null) {
                            availableInRecipeUnit = converted;
                          } else {
                            availableInRecipeUnit = 0;
                          }
                        }
                        isInsufficientForProduction = availableInRecipeUnit < recipeReq.quantity_required;
                      }

                      let statusLabel = "In Stock";
                      let statusClass = "bg-success/10 text-success border-success/30";
                      if (isInsufficientForProduction) {
                        statusLabel = "Can't Produce";
                        statusClass = "bg-destructive/10 text-destructive border-destructive/30";
                      } else if (isLowStock) {
                        statusLabel = "Low Stock";
                        statusClass = "bg-destructive/10 text-destructive border-destructive/30";
                      }

                      return (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">{item.product_name}</TableCell>
                          <TableCell>{item.ingredient_name}</TableCell>
                          <TableCell className="text-right font-mono">
                            {formatQuantity(item.quantity, item.unit)} {item.unit}
                          </TableCell>
                          <TableCell className="text-right font-mono">
                            ₹{item.total_cost.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={isLowStock || isInsufficientForProduction ? "destructive" : "secondary"}
                              className={cn(statusClass)}
                            >
                              {statusLabel}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default Inventory;
