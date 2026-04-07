import { useState, useEffect } from "react";
import { Factory, Plus, AlertTriangle, CheckCircle, History } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { useProducts } from "@/hooks/useProducts";
import { useToast } from "@/hooks/use-toast";
import { RecipeManager } from "@/components/production/RecipeManager";
import { BatchHistory } from "@/components/production/BatchHistory";
import { convertUnit } from "@/lib/unitConversion";

interface IngredientRequirement {
  ingredient_name: string;
  quantity_required: number;
  unit: string;
  available_stock: number;
  needed: number;
  sufficient: boolean;
}

const Production = () => {
  const { user } = useAuth();
  const { products, isLoading: productsLoading } = useProducts();
  const { toast } = useToast();
  
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [productionQuantity, setProductionQuantity] = useState<number>(1);
  const [requirements, setRequirements] = useState<IngredientRequirement[]>([]);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isProducing, setIsProducing] = useState(false);
  const [showRecipeManager, setShowRecipeManager] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const canProduce = requirements.length > 0 && requirements.every(r => r.sufficient);
  const hasInsufficientStock = requirements.some(r => !r.sufficient);

  useEffect(() => {
    if (selectedProductId && productionQuantity > 0) {
      calculateRequirements();
    } else {
      setRequirements([]);
    }
  }, [selectedProductId, productionQuantity]);

  const calculateRequirements = async () => {
    if (!user || !selectedProductId) return;

    setIsCalculating(true);
    try {
      // Get recipe for selected product
      const { data: recipes, error: recipeError } = await supabase
        .from("product_recipes")
        .select("ingredient_name, quantity_required, unit")
        .eq("product_id", selectedProductId)
        .eq("user_id", user.id);

      if (recipeError) throw recipeError;

      if (!recipes || recipes.length === 0) {
        setRequirements([]);
        return;
      }

      // Get current inventory for the product
      const { data: inventory, error: invError } = await supabase
        .from("product_ingredients")
        .select("ingredient_name, quantity, unit")
        .eq("product_id", selectedProductId)
        .eq("user_id", user.id);

      if (invError) throw invError;

      // Calculate requirements
      const reqs: IngredientRequirement[] = recipes.map(recipe => {
        const stock = inventory?.find(i => i.ingredient_name === recipe.ingredient_name);
        const availableInStockUnit = stock?.quantity || 0;
        const stockUnit = stock?.unit || "kg";
        
        const needed = recipe.quantity_required * productionQuantity;
        let available = availableInStockUnit;
        
        if (stockUnit !== recipe.unit) {
          const converted = convertUnit(availableInStockUnit, stockUnit, recipe.unit);
          if (converted !== null) {
            available = converted;
          } else {
            available = 0; // Incompatible units
          }
        }
        
        return {
          ingredient_name: recipe.ingredient_name,
          quantity_required: recipe.quantity_required,
          unit: recipe.unit,
          available_stock: available,
          needed,
          sufficient: available >= needed
        };
      });

      setRequirements(reqs);
    } catch (error) {
      console.error("Error calculating requirements:", error);
      toast({
        title: "Error",
        description: "Failed to calculate ingredient requirements",
        variant: "destructive",
      });
    } finally {
      setIsCalculating(false);
    }
  };

  const handleProduce = async () => {
    if (!user || !selectedProductId || !canProduce) return;

    setIsProducing(true);
    try {
      // Use edge function for atomic batch production
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.access_token) {
        throw new Error("No valid session");
      }

      const response = await supabase.functions.invoke("produce-batch", {
        body: {
          product_id: selectedProductId,
          quantity: productionQuantity
        }
      });

      if (response.error) {
        throw new Error(response.error.message || "Production failed");
      }

      const result = response.data;

      if (!result.success) {
        // Handle insufficient stock errors
        if (result.details && Array.isArray(result.details)) {
          toast({
            title: "Insufficient Stock",
            description: result.details.join("; "),
            variant: "destructive",
          });
        } else {
          throw new Error(result.error || "Production failed");
        }
        return;
      }

      toast({
        title: "Production Complete",
        description: `Successfully produced ${productionQuantity} unit(s)`,
      });

      // Reset form
      setProductionQuantity(1);
      setRequirements([]);
      setSelectedProductId("");
    } catch (error: any) {
      console.error("Error during production:", error);
      toast({
        title: "Production Failed",
        description: error.message || "An error occurred during production. No changes were made.",
        variant: "destructive",
      });
    } finally {
      setIsProducing(false);
    }
  };

  const selectedProduct = products.find(p => p.id === selectedProductId);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-foreground">Production</h1>
            <p className="text-muted-foreground">
              Manufacture products and manage ingredient deductions
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowHistory(true)}>
              <History className="h-4 w-4 mr-2" />
              History
            </Button>
            <Button variant="outline" onClick={() => setShowRecipeManager(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Manage Recipes
            </Button>
          </div>
        </div>

        {/* Production Form */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Factory className="h-5 w-5 text-primary" />
              Create New Batch
            </CardTitle>
            <CardDescription>
              Select a product and quantity to manufacture
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="product">Product to Manufacture</Label>
                <Select
                  value={selectedProductId}
                  onValueChange={setSelectedProductId}
                  disabled={productsLoading}
                >
                  <SelectTrigger id="product">
                    <SelectValue placeholder="Select a product" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border">
                    {products.map(product => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="quantity">Production Quantity</Label>
                <Input
                  id="quantity"
                  type="number"
                  min={1}
                  value={productionQuantity}
                  onChange={(e) => setProductionQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                />
              </div>
            </div>

            {/* Requirements Table */}
            {selectedProductId && (
              <div className="space-y-4">
                <h3 className="font-semibold">Ingredient Requirements</h3>
                
                {isCalculating ? (
                  <div className="text-center py-8 text-muted-foreground">
                    Calculating requirements...
                  </div>
                ) : requirements.length === 0 ? (
                  <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No Recipe Defined</AlertTitle>
                    <AlertDescription>
                      This product has no recipe. Please add ingredient requirements in the Recipe Manager.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <>
                    {hasInsufficientStock && (
                      <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>Insufficient Stock</AlertTitle>
                        <AlertDescription>
                          Some ingredients don't have enough stock. Production cannot proceed.
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="rounded-lg border border-border overflow-hidden">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableHead className="font-semibold">Ingredient</TableHead>
                            <TableHead className="font-semibold text-right">Per Unit</TableHead>
                            <TableHead className="font-semibold text-right">Needed</TableHead>
                            <TableHead className="font-semibold text-right">Available</TableHead>
                            <TableHead className="font-semibold text-center">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {requirements.map((req, idx) => (
                            <TableRow key={idx} className={!req.sufficient ? "bg-destructive/5" : ""}>
                              <TableCell className="font-medium">{req.ingredient_name}</TableCell>
                              <TableCell className="text-right font-mono">
                                {req.quantity_required} {req.unit}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {req.needed.toFixed(2)} {req.unit}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {req.available_stock.toFixed(2)} {req.unit}
                              </TableCell>
                              <TableCell className="text-center">
                                {req.sufficient ? (
                                  <Badge className="bg-success/10 text-success border-success/30">
                                    <CheckCircle className="h-3 w-3 mr-1" />
                                    OK
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive">
                                    <AlertTriangle className="h-3 w-3 mr-1" />
                                    Insufficient
                                  </Badge>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Produce Button */}
            <div className="flex justify-end pt-4 border-t border-border">
              <Button
                size="lg"
                onClick={handleProduce}
                disabled={!canProduce || isProducing}
                className="gap-2"
              >
                <Factory className="h-4 w-4" />
                {isProducing ? "Processing..." : `Produce ${productionQuantity} Unit(s)`}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recipe Manager Modal */}
      <RecipeManager
        open={showRecipeManager}
        onOpenChange={setShowRecipeManager}
        products={products}
      />

      {/* Batch History Modal */}
      <BatchHistory
        open={showHistory}
        onOpenChange={setShowHistory}
      />
    </AppLayout>
  );
};

export default Production;
