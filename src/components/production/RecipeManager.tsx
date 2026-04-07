import { useState, useEffect, useRef } from "react";
import { Plus, Trash2, Save, ChefHat, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";

interface Product {
  id: string;
  name: string;
}

interface RecipeItem {
  id?: string;
  ingredient_name: string;
  quantity_required: number;
  unit: string;
}

interface RecipeManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
}

export function RecipeManager({ open, onOpenChange, products }: RecipeManagerProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const recipeListRef = useRef<HTMLDivElement>(null);
  
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [recipes, setRecipes] = useState<RecipeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newIngredient, setNewIngredient] = useState({ name: "", quantity: "", unit: "kg" });
  const [existingIngredients, setExistingIngredients] = useState<string[]>([]);
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (selectedProductId && open) {
      fetchRecipes();
    } else {
      setRecipes([]);
    }
  }, [selectedProductId, open]);

  useEffect(() => {
    if (open && user) {
      fetchExistingIngredients();
    }
  }, [open, user]);

  const fetchExistingIngredients = async () => {
    if (!user) return;
    try {
      // Get unique ingredient names from product_ingredients and bill_items
      const [ingredientsRes, billItemsRes] = await Promise.all([
        supabase
          .from("product_ingredients")
          .select("ingredient_name")
          .eq("user_id", user.id),
        supabase
          .from("bill_items")
          .select("item_name, bill_id")
      ]);

      const names = new Set<string>();
      ingredientsRes.data?.forEach(i => names.add(i.ingredient_name));
      billItemsRes.data?.forEach(i => names.add(i.item_name));
      setExistingIngredients(Array.from(names).sort());
    } catch (error) {
      console.error("Error fetching existing ingredients:", error);
    }
  };

  const fetchRecipes = async () => {
    if (!user || !selectedProductId) return;

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("product_recipes")
        .select("id, ingredient_name, quantity_required, unit")
        .eq("product_id", selectedProductId)
        .eq("user_id", user.id)
        .order("ingredient_name");

      if (error) throw error;
      setRecipes(data || []);
    } catch (error) {
      console.error("Error fetching recipes:", error);
      toast({
        title: "Error",
        description: "Failed to load recipe",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddIngredient = () => {
    if (!newIngredient.name.trim() || !newIngredient.quantity) {
      toast({
        title: "Validation Error",
        description: "Please enter ingredient name and quantity",
        variant: "destructive",
      });
      return;
    }

    const exists = recipes.some(
      r => r.ingredient_name.toLowerCase() === newIngredient.name.toLowerCase()
    );

    if (exists) {
      toast({
        title: "Duplicate Ingredient",
        description: "This ingredient is already in the recipe",
        variant: "destructive",
      });
      return;
    }

    setRecipes(prev => [
      ...prev,
      {
        ingredient_name: newIngredient.name.trim(),
        quantity_required: parseFloat(newIngredient.quantity),
        unit: newIngredient.unit
      }
    ]);

    setNewIngredient({ name: "", quantity: "", unit: "kg" });
    setShowSuggestions(false);

    // Auto-scroll to bottom after adding
    setTimeout(() => {
      recipeListRef.current?.scrollTo({
        top: recipeListRef.current.scrollHeight,
        behavior: "smooth"
      });
    }, 100);

    toast({
      title: "Ingredient Added",
      description: `${newIngredient.name.trim()} added to recipe. Don't forget to save!`,
    });
  };

  const handleRemoveIngredient = (index: number) => {
    setRecipes(recipes.filter((_, i) => i !== index));
  };

  const handleSelectExistingIngredient = (name: string) => {
    setNewIngredient(prev => ({ ...prev, name }));
    setShowSuggestions(false);
  };

  const handleSaveRecipe = async () => {
    if (!user || !selectedProductId) return;

    setIsSaving(true);
    try {
      const { error: deleteError } = await supabase
        .from("product_recipes")
        .delete()
        .eq("product_id", selectedProductId)
        .eq("user_id", user.id);

      if (deleteError) throw deleteError;

      if (recipes.length > 0) {
        const { error: insertError } = await supabase
          .from("product_recipes")
          .insert(
            recipes.map(r => ({
              product_id: selectedProductId,
              ingredient_name: r.ingredient_name,
              quantity_required: r.quantity_required,
              unit: r.unit,
              user_id: user.id
            }))
          );

        if (insertError) throw insertError;
      }

      toast({
        title: "Recipe Saved",
        description: "Product recipe has been updated successfully",
      });
    } catch (error) {
      console.error("Error saving recipe:", error);
      toast({
        title: "Error",
        description: "Failed to save recipe",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const selectedProduct = products.find(p => p.id === selectedProductId);

  const filteredSuggestions = existingIngredients.filter(name => {
    const matchesSearch = name.toLowerCase().includes(newIngredient.name.toLowerCase());
    const notAlreadyInRecipe = !recipes.some(
      r => r.ingredient_name.toLowerCase() === name.toLowerCase()
    );
    return matchesSearch && notAlreadyInRecipe;
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col bg-popover">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ChefHat className="h-5 w-5 text-primary" />
            Recipe Manager
          </DialogTitle>
          <DialogDescription>
            Define ingredient requirements per unit of product
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto space-y-6" ref={recipeListRef}>
          {/* Product Selection */}
          <div className="space-y-2">
            <Label>Select Product</Label>
            <Select value={selectedProductId} onValueChange={setSelectedProductId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a product to edit recipe" />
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

          {selectedProductId && (
            <>
              {/* Add Ingredient Form */}
              <div className="space-y-2">
                <Label>Add Ingredient</Label>
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search or type ingredient name"
                        value={newIngredient.name}
                        onChange={(e) => {
                          setNewIngredient({ ...newIngredient, name: e.target.value });
                          setShowSuggestions(e.target.value.length > 0);
                        }}
                        onFocus={() => {
                          if (newIngredient.name.length > 0 || existingIngredients.length > 0) {
                            setShowSuggestions(true);
                          }
                        }}
                        onBlur={() => {
                          // Delay to allow click on suggestion
                          setTimeout(() => setShowSuggestions(false), 200);
                        }}
                        className="pl-9"
                      />
                    </div>
                    {showSuggestions && filteredSuggestions.length > 0 && (
                      <div className="absolute z-50 w-full mt-1 bg-popover border border-border rounded-md shadow-lg max-h-40 overflow-auto">
                        {filteredSuggestions.map(name => (
                          <button
                            key={name}
                            type="button"
                            className="w-full text-left px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectExistingIngredient(name);
                            }}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <Input
                    type="number"
                    placeholder="Qty"
                    value={newIngredient.quantity}
                    onChange={(e) => setNewIngredient({ ...newIngredient, quantity: e.target.value })}
                    className="w-24"
                    min="0"
                    step="0.01"
                  />
                  <Select
                    value={newIngredient.unit}
                    onValueChange={(value) => setNewIngredient({ ...newIngredient, unit: value })}
                  >
                    <SelectTrigger className="w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      <SelectItem value="kg">kg</SelectItem>
                      <SelectItem value="g">g</SelectItem>
                      <SelectItem value="L">L</SelectItem>
                      <SelectItem value="ml">ml</SelectItem>
                      <SelectItem value="pcs">pcs</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button onClick={handleAddIngredient} size="icon">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {existingIngredients.length > 0 && !newIngredient.name && (
                  <p className="text-xs text-muted-foreground">
                    💡 Start typing to see suggestions from your existing inventory
                  </p>
                )}
              </div>

              {/* Recipe Table */}
              <div className="space-y-2">
                <Label>Recipe for {selectedProduct?.name} ({recipes.length} ingredients)</Label>
                {isLoading ? (
                  <div className="text-center py-8 text-muted-foreground">Loading...</div>
                ) : recipes.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground border border-dashed border-border rounded-lg">
                    No ingredients added yet. Add ingredients above.
                  </div>
                ) : (
                  <div className="rounded-lg border border-border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                          <TableHead>Ingredient</TableHead>
                          <TableHead className="text-right">Quantity per Unit</TableHead>
                          <TableHead className="w-16"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recipes.map((recipe, index) => (
                          <TableRow key={index}>
                            <TableCell className="font-medium">{recipe.ingredient_name}</TableCell>
                            <TableCell className="text-right font-mono">
                              {recipe.quantity_required} {recipe.unit}
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleRemoveIngredient(index)}
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Save Button */}
        {selectedProductId && (
          <div className="flex justify-end pt-4 border-t border-border">
            <Button onClick={handleSaveRecipe} disabled={isSaving} className="gap-2">
              <Save className="h-4 w-4" />
              {isSaving ? "Saving..." : "Save Recipe"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
