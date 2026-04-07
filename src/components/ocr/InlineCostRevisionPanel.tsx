import { useState, useEffect, useMemo } from "react";
import { TrendingUp, TrendingDown, Minus, DollarSign, AlertTriangle, Loader2, Save } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { RecipeIngredient, useCostRevision } from "@/hooks/useCostRevision";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface InlineCostRevisionPanelProps {
  productId: string;
  productName: string;
  onIngredientsChange: (ingredients: RecipeIngredient[], sellingPrice: number, allFilled: boolean) => void;
}

export function InlineCostRevisionPanel({
  productId,
  productName,
  onIngredientsChange,
}: InlineCostRevisionPanelProps) {
  const { fetchRecipeWithPrices, calculateRevision, fetchSellingPrice, saveRevision, isLoading } =
    useCostRevision();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [originalIngredients, setOriginalIngredients] = useState<RecipeIngredient[]>([]);
  const [sellingPrice, setSellingPrice] = useState<number>(0);
  const [loaded, setLoaded] = useState(false);
  const [noRecipe, setNoRecipe] = useState(false);
  const [isSavingIngredients, setIsSavingIngredients] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    if (authLoading || !user) return;

    let cancelled = false;
    setLoaded(false);
    setNoRecipe(false);
    setValidationErrors({});

    (async () => {
      const [recipe, sp] = await Promise.all([
        fetchRecipeWithPrices(productId),
        fetchSellingPrice(productId),
      ]);
      if (cancelled) return;
      if (!recipe || recipe.length === 0) {
        setNoRecipe(true);
        setIngredients([]);
        setOriginalIngredients([]);
        setLoaded(true);
        onIngredientsChange([], sp, true);
        return;
      }
      setIngredients(recipe);
      setOriginalIngredients(recipe.map(i => ({ ...i })));
      setSellingPrice(sp);
      setLoaded(true);
      const allFilled = recipe.every((i) => i.new_price > 0);
      onIngredientsChange(recipe, sp, allFilled);
    })();

    return () => { cancelled = true; };
  }, [productId, user, authLoading]);

  const hasChanges = useMemo(() => {
    return ingredients.some((ing, idx) => ing.new_price !== originalIngredients[idx]?.new_price);
  }, [ingredients, originalIngredients]);

  const updatePrice = (index: number, rawValue: number) => {
    const newPrice = Math.max(0, rawValue);
    const updated = ingredients.map((ing, i) =>
      i === index ? { ...ing, new_price: newPrice } : ing
    );
    setIngredients(updated);

    // Clear validation error for this row
    setValidationErrors(prev => {
      const next = { ...prev };
      delete next[index];
      return next;
    });

    const allFilled = updated.every((i) => i.new_price > 0);
    onIngredientsChange(updated, sellingPrice, allFilled);
  };

  const handleSellingPriceChange = (sp: number) => {
    setSellingPrice(sp);
    const allFilled = ingredients.every((i) => i.new_price > 0);
    onIngredientsChange(ingredients, sp, allFilled);
  };

  const handleSaveIngredients = async () => {
    // Validate all rows
    const errors: Record<number, string> = {};
    ingredients.forEach((ing, idx) => {
      if (ing.new_price <= 0) {
        errors[idx] = "Price per KG must be greater than 0";
      }
    });

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      toast({
        title: "Validation Error",
        description: "Please fix invalid ingredient prices before saving.",
        variant: "destructive",
      });
      return;
    }

    setIsSavingIngredients(true);
    try {
      const revision = calculateRevision(ingredients, sellingPrice);
      // We pass null bill_id since this is a manual save, not tied to a bill
      const success = await saveRevision(productId, null, ingredients, revision);

      if (success) {
        toast({
          title: "Ingredients updated successfully",
          description: `${ingredients.length} ingredient(s) saved.`,
        });
        // Update originals to reflect saved state
        setOriginalIngredients(ingredients.map(i => ({ ...i })));
      } else {
        toast({
          title: "Failed to save ingredients. Try again.",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Failed to save ingredients. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSavingIngredients(false);
    }
  };

  const revision = useMemo(
    () => calculateRevision(ingredients, sellingPrice),
    [ingredients, sellingPrice]
  );

  if (isLoading || !loaded) {
    return (
      <div className="py-6 text-center text-muted-foreground flex items-center justify-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading recipe ingredients...
      </div>
    );
  }

  if (noRecipe) {
    return (
      <Alert className="border-warning bg-warning/10">
        <AlertTriangle className="h-4 w-4 text-warning" />
        <AlertDescription className="text-sm">
          No recipe found for <strong>{productName}</strong>. Please configure ingredients in Product Recipe before saving bills.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4 bg-muted/30">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-primary" />
          <h4 className="text-sm font-semibold text-foreground">Ingredient Cost Update</h4>
        </div>
        <Button
          size="sm"
          onClick={handleSaveIngredients}
          disabled={!hasChanges || isSavingIngredients || Object.keys(validationErrors).length > 0}
        >
          {isSavingIngredients ? (
            <Loader2 className="h-4 w-4 animate-spin mr-1" />
          ) : (
            <Save className="h-4 w-4 mr-1" />
          )}
          Save Ingredients
        </Button>
      </div>

      {/* Selling Price */}
      <div className="space-y-1">
        <Label className="text-xs">Selling Price (per unit)</Label>
        <Input
          type="number"
          min={0}
          step={0.01}
          value={sellingPrice || ""}
          onChange={(e) => handleSellingPriceChange(parseFloat(e.target.value) || 0)}
          placeholder="Enter selling price"
          className="w-48 h-8 text-sm"
        />
      </div>

      {/* Ingredient Price Table */}
      <div className="rounded-lg border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="text-xs font-semibold">Ingredient</TableHead>
              <TableHead className="text-xs font-semibold text-right">Qty/Unit</TableHead>
              <TableHead className="text-xs font-semibold text-right">Previous Cost</TableHead>
              <TableHead className="text-xs font-semibold text-right">New Cost</TableHead>
              <TableHead className="text-xs font-semibold text-right">Difference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ingredients.map((ing, idx) => {
              const diff = ing.new_price - ing.old_price;
              const diffPct =
                ing.old_price > 0
                  ? ((diff / ing.old_price) * 100).toFixed(1)
                  : ing.new_price > 0
                  ? "NEW"
                  : "0";

              return (
                <TableRow key={idx} className={validationErrors[idx] ? "bg-destructive/5" : ""}>
                  <TableCell className="text-sm font-medium">
                    {ing.ingredient_name}
                    {validationErrors[idx] && (
                      <p className="text-xs text-destructive mt-0.5">{validationErrors[idx]}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {Math.round(ing.quantity_required * 10000) / 10000} {ing.unit}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm text-muted-foreground">
                    ₹{ing.old_price.toFixed(2)}/{ing.unit || "kg"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      value={ing.new_price || ""}
                      onChange={(e) =>
                        updatePrice(idx, parseFloat(e.target.value) || 0)
                      }
                      className={cn(
                        "w-24 h-7 text-right text-sm ml-auto",
                        validationErrors[idx] && "border-destructive"
                      )}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    {diff !== 0 ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-xs",
                          diff > 0
                            ? "text-destructive border-destructive/30"
                            : "text-success border-success/30"
                        )}
                      >
                        {diff > 0 ? (
                          <TrendingUp className="h-3 w-3 mr-1" />
                        ) : (
                          <TrendingDown className="h-3 w-3 mr-1" />
                        )}
                        {diff > 0 ? "+" : ""}
                        {diffPct}%
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="font-mono text-xs text-muted-foreground">
                        <Minus className="h-3 w-3 mr-1" />
                        0%
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <CardContent className="p-3 space-y-0.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Product Cost</p>
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-muted-foreground line-through">
                ₹{revision.old_total_cost.toFixed(2)}
              </span>
              <span className="text-base font-bold">
                ₹{revision.new_total_cost.toFixed(2)}
              </span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 space-y-0.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Profit</p>
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-muted-foreground line-through">
                ₹{revision.old_profit.toFixed(2)}
              </span>
              <span
                className={cn(
                  "text-base font-bold",
                  revision.new_profit >= 0 ? "text-success" : "text-destructive"
                )}
              >
                ₹{revision.new_profit.toFixed(2)}
              </span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 space-y-0.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Old Margin</p>
            <span className="text-base font-bold">{revision.old_margin.toFixed(1)}%</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 space-y-0.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">New Margin</p>
            <span
              className={cn(
                "text-base font-bold",
                revision.new_margin >= revision.old_margin
                  ? "text-success"
                  : "text-destructive"
              )}
            >
              {revision.new_margin.toFixed(1)}%
            </span>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
