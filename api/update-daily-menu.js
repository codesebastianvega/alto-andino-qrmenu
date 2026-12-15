import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://gqjfjtzsdpslwffbqqyw.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY);
    const brandId = 'a63da806-a62a-49b9-a833-07e0976785ad';
    const locationId = '48be7326-6355-481b-b334-b7edc4b82e6f';
    const baseUrl = 'https://aluna-qrmenu.vercel.app';

    if (req.query?.action === 'remove-product' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const ids = Array.isArray(body.productIds) ? body.productIds : (body.productId ? [body.productId] : []);
      if (ids.length === 0) return res.status(400).json({ error: 'productId or productIds required' });

      const results = [];
      for (const pid of ids) {
        // Detach historical order_items if nullable, otherwise hide cleanly (category_id: null, is_active: false)
        await supabase.from('order_items').update({ product_id: null }).eq('product_id', pid);
        await supabase.from('location_product_status').delete().eq('product_id', pid);
        await supabase.from('location_product_prices').delete().eq('product_id', pid);
        const { error: delErr } = await supabase.from('products').delete().eq('id', pid);
        if (delErr) {
          await supabase.from('products').update({ is_active: false, stock_status: 'out', category_id: null, subcategory: null }).eq('id', pid);
          results.push({ id: pid, mode: 'hidden_archived', reason: delErr.message });
        } else {
          results.push({ id: pid, mode: 'deleted' });
        }
      }
      return res.status(200).json({ success: true, results });
    }

    if (req.query?.action === 'finalize-pastas-to-ramen') {
      const pastaIds = [
        'b0000b16-0000-4000-a000-000000000006', // Pasta Alfredo
        'b0000f01-0000-4000-a000-000000000001', // Conchiglie Rosso
        'b0000f02-0000-4000-a000-000000000002', // Espagueti Boloñesa
        'b0000f03-0000-4000-a000-000000000003'  // Espagueti Boloñesa Veggie
      ];
      const removed = [];
      for (const pid of pastaIds) {
        await supabase.from('location_product_status').delete().eq('product_id', pid);
        await supabase.from('location_product_prices').delete().eq('product_id', pid);
        const { error: delErr } = await supabase.from('products').delete().eq('id', pid);
        if (delErr) {
          await supabase.from('products').update({ is_active: false, stock_status: 'out', category_id: null, subcategory: null }).eq('id', pid);
          removed.push({ id: pid, mode: 'hidden_archived' });
        } else {
          removed.push({ id: pid, mode: 'deleted' });
        }
      }

      // Borrar grupo de modificadores de Pastas
      await supabase.from('modifier_options').delete().eq('group_id', 'b0000c20-0000-4000-a000-000000000002');
      await supabase.from('modifier_groups').delete().eq('id', 'b0000c20-0000-4000-a000-000000000002');

      // Renombrar categoría BOKU Pastas & Ramen -> Ramen & Sushi (pausada por ahora)
      await supabase.from('categories').update({
        name: 'Ramen & Sushi',
        slug: 'ramen-sushi',
        banner_title: 'Ramen & Sushi',
        banner_description: 'Próximamente · Línea oriental de ramen artesanal y sushi.',
        is_active: false
      }).eq('id', 'b0000c03-0000-4000-a000-000000000003');

      return res.status(200).json({ success: true, removed, category: 'Ramen & Sushi (pausada)' });
    }

    if (req.query?.action === 'cleanup-dead-inventory' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const { recipeIdsToDelete = [], ingredientIdsToDelete = [] } = body;
      const log = { deletedRecipes: 0, skippedRecipes: [], deletedIngredients: 0, skippedIngredients: [] };

      for (const rid of recipeIdsToDelete) {
        // Unlink any archived/inactive product still pointing to this dead recipe
        await supabase.from('products').update({ recipe_id: null }).eq('recipe_id', rid).is('category_id', null);
        await supabase.from('recipe_ingredients').delete().eq('recipe_id', rid);
        const { error } = await supabase.from('recipes').delete().eq('id', rid);
        if (error) log.skippedRecipes.push({ id: rid, reason: error.message });
        else log.deletedRecipes++;
      }

      for (const iid of ingredientIdsToDelete) {
        await supabase.from('recipe_ingredients').delete().eq('ingredient_id', iid);
        const { error } = await supabase.from('ingredients').delete().eq('id', iid);
        if (error) log.skippedIngredients.push({ id: iid, reason: error.message });
        else log.deletedIngredients++;
      }

      return res.status(200).json({ success: true, log });
    }

    if (req.query?.action === 'sync-recipe-suggested-prices') {
      const { data: linkedProds, error } = await supabase
        .from('products')
        .select('id, name, price, recipe_id')
        .eq('brand_id', brandId)
        .not('recipe_id', 'is', null)
        .not('category_id', 'is', null);
      if (error) throw error;

      let synced = 0;
      for (const p of linkedProds || []) {
        if (Number(p.price) > 0) {
          const { error: uErr } = await supabase
            .from('recipes')
            .update({ suggested_price: Number(p.price) })
            .eq('id', p.recipe_id);
          if (!uErr) synced++;
        }
      }
      return res.status(200).json({ success: true, synced });
    }

    if (req.query?.action === 'apply-pricing-and-modifiers') {
      const sharedProteinId = '8f582795-7202-4232-8efc-cc8ac425f982';
      const nikkeiProteinId = 'b0000b38-0000-4000-a000-000000000001';
      const nikkeiSalsaId = 'b0000b32-0000-4000-a000-000000000001';
      const chopSalsaId = 'e7ee2ed3-466f-4818-b7b5-dd3683e275c4';
      const drinkIncludedId = 'b0000b20-0000-4000-a000-000000000001';
      const soupExtraId = 'b0000b30-0000-4000-a000-000000000001';
      const juiceExtraGroupId = 'b0000b36-0000-4000-a000-000000000001';
      const juiceExtraOptId = 'b0000b37-0000-4000-a000-000000000001';
      const arrocesExtrasId = 'b0000b33-0000-4000-a000-000000000001';
      const drinkUpsellId = 'b0000d14-0000-4000-a000-000000000008';

      const log = { updatedProducts: [], updatedGroups: [] };

      // 1. Actualizar grupo compartido de proteína: Cerdo $0 (base) / Pollo +$2.000
      await supabase.from('modifier_groups').update({
        name: '🥩 Elige tu Proteína',
        description: 'Base Cerdo incluida ($0) · Cambiar a Pechuga de Pollo (+$2.000)'
      }).eq('id', sharedProteinId);

      const { data: protOpts } = await supabase.from('modifier_options').select('id, name').eq('group_id', sharedProteinId);
      for (const opt of protOpts || []) {
        if (/cerdo/i.test(opt.name || '')) {
          await supabase.from('modifier_options').update({ name: 'Cerdo (Base)', price: 0, sort_order: 1 }).eq('id', opt.id);
        } else if (/pollo/i.test(opt.name || '')) {
          await supabase.from('modifier_options').update({ name: 'Pechuga de Pollo', price: 2000, sort_order: 2 }).eq('id', opt.id);
        }
      }
      log.updatedGroups.push('Elige tu Proteína (Cerdo $0 / Pollo +$2.000)');

      // 2. Crear grupo propio de proteína para Bento Nikkei (ya vale $17.000 con Pollo incluido)
      await supabase.from('modifier_groups').upsert({
        id: nikkeiProteinId,
        brand_id: brandId,
        name: '🍗 Elige tu Proteína',
        description: 'Pechuga de Pollo incluida en Bento Nikkei (o cámbiala por Cerdo sin costo extra)',
        is_required: true,
        min_select: 1,
        max_select: 1,
        allow_quantity: false
      }, { onConflict: 'id' });
      await supabase.from('modifier_options').upsert([
        { id: 'b0000b38-0001-4000-a000-000000000001', group_id: nikkeiProteinId, name: 'Pechuga de Pollo (Original)', price: 0, sort_order: 1, is_active: true, stock_status: 'in' },
        { id: 'b0000b38-0001-4000-a000-000000000002', group_id: nikkeiProteinId, name: 'Cerdo', price: 0, sort_order: 2, is_active: true, stock_status: 'in' }
      ], { onConflict: 'id' });

      // 3. Crear grupo opcional Vaso de Jugo del Día (+$2.000)
      await supabase.from('modifier_groups').upsert({
        id: juiceExtraGroupId,
        brand_id: brandId,
        name: '🥤 ¿Agregas Vaso de Jugo del Día?',
        description: 'Opcional · Agrega un vaso de jugo/panelada natural del día por $2.000',
        is_required: false,
        min_select: 0,
        max_select: 1,
        allow_quantity: false
      }, { onConflict: 'id' });
      await supabase.from('modifier_options').upsert({
        id: juiceExtraOptId,
        group_id: juiceExtraGroupId,
        name: '🥤 Vaso de Jugo / Panelada del Día',
        price: 2000,
        sort_order: 1,
        is_active: true,
        stock_status: 'in'
      }, { onConflict: 'id' });
      log.updatedGroups.push('¿Agregas Vaso de Jugo del Día? (+$2.000)');

      // 4. Actualizar salsa original de Chop Boku a Limón y Finas Hierbas (sin miel-mostaza)
      const { data: chopOpts } = await supabase.from('modifier_options').select('id, name').eq('group_id', chopSalsaId);
      for (const opt of chopOpts || []) {
        if (/finas hierbas/i.test(opt.name || '')) {
          await supabase.from('modifier_options').update({ name: 'Limón y finas hierbas (Original)', price: 0 }).eq('id', opt.id);
        }
      }
      await supabase.from('products').update({
        description: 'Cubos de cerdo (o pollo +$2.000) al limón y finas hierbas o con salsa de champiñones. Incluye cebolla roja encurtida, arroz, chop suey de verduras con brócoli y papitas en cascos doradas. 🥤 Incluye bebida de la casa (sopa opcional +$3.000).'
      }).eq('id', '37aba4fb-1226-4d75-998a-ff09b809cc71');
      log.updatedProducts.push('Chop Boku (Limón y finas hierbas)');

      // 5. Bento Nikkei -> $17.000 + grupo propio de proteína (sin doble cobro de pollo)
      await supabase.from('products').update({
        price: 17000,
        margin: 56.31,
        modifier_groups: [nikkeiProteinId, nikkeiSalsaId, drinkIncludedId, soupExtraId]
      }).eq('id', 'b0000b27-0000-4000-a000-000000000027');
      log.updatedProducts.push('Bento Nikkei ($17.000)');

      // 6. Yakimeshi Wok -> sin sopa/jugo fijos, con huevo en descripción, + extras, sopa +$3k, jugo +$2k
      await supabase.from('products').update({
        description: 'Arroz salteado al fuego del wok con huevo revuelto, salsa de soya, zanahoria y arveja verde, coronado con cubos de cerdo (o pollo +$2.000), bastones de pepino fresco, cebollín picado y ajonjolí tostado.',
        modifier_groups: [sharedProteinId, arrocesExtrasId, soupExtraId, juiceExtraGroupId]
      }).eq('id', '17633d36-ddd9-4334-940b-cf57b6fba825');
      log.updatedProducts.push('Yakimeshi Wok (sin sopa/jugo fijos + upgrade jugo $2k)');

      // 7. Arroz con Pollo y Mazorcada -> agregar upgrade opcional de Jugo (+$2.000)
      await supabase.from('products').update({
        modifier_groups: [arrocesExtrasId, soupExtraId, juiceExtraGroupId]
      }).in('id', ['b0000b21-0000-4000-a000-000000000021', 'b0000b22-0000-4000-a000-000000000022']);
      log.updatedProducts.push('Arroz con Pollo & Mazorcada (+upgrade jugo $2k)');

      // 8. Poke Tori Katsu -> $25.000, solo poke + jugo opcional / bebida (sin sopa ni entrada incluida)
      await supabase.from('products').update({
        price: 25000,
        margin: 79.07,
        modifier_groups: [juiceExtraGroupId, drinkUpsellId]
      }).eq('id', 'b0000b25-0000-4000-a000-000000000025');
      log.updatedProducts.push('Poke Tori Katsu ($25.000, solo poke + bebida opcional)');

      // 9. Boku Fresh -> $26.000 y Tokyo Crunchy -> $27.000 (precios aterrizados sin salmón/atún)
      await supabase.from('products').update({ price: 26000 }).eq('id', 'd07007ec-761b-4f40-bad5-799c1154b9ab');
      await supabase.from('products').update({ price: 27000 }).eq('id', 'b0000b02-0000-4000-a000-000000000002');
      log.updatedProducts.push('Boku Fresh ($26.000), Tokyo Crunchy ($27.000)');

      return res.status(200).json({ success: true, hasServiceKey: Boolean(SUPABASE_SERVICE_KEY), log });
    }

    if (req.query?.action === 'audit-recipes') {
      const [ingRes, recRes, prodRes] = await Promise.all([
        supabase
          .from('ingredients')
          .select('*')
          .eq('brand_id', brandId)
          .order('name', { ascending: true }),
        supabase
          .from('recipes')
          .select('*, recipe_ingredients!recipe_ingredients_recipe_id_fkey(ingredient_id, quantity)')
          .eq('brand_id', brandId)
          .order('name', { ascending: true }),
        supabase
          .from('products')
          .select('id, name, price, cost, margin, recipe_id, is_active, category_id')
          .eq('brand_id', brandId)
          .not('category_id', 'is', null)
          .order('name', { ascending: true })
      ]);

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        ingredientsError: ingRes.error?.message || null,
        recipesError: recRes.error?.message || null,
        ingredientsCount: (ingRes.data || []).length,
        recipesCount: (recRes.data || []).length,
        ingredients: ingRes.data || [],
        recipes: recRes.data || [],
        products: prodRes.data || []
      });
    }

    if (req.query?.action === 'save-recipe' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const {
        recipeId,
        name,
        productId,
        productName,
        productDescription,
        categoryId,
        deleteModifierGroupIds = [],
        yieldPortions = 1,
        items = [], // [{ ingredient_id, quantity }]
        ingredientUpdates = [], // [{ id, unit_cost, purchase_price, conversion_factor, name, usage_unit, purchase_unit, category }]
        newPrice
      } = body;

      // 1. Optional ingredient cost updates or creations (supports upsert when isNew: true)
      for (const upd of ingredientUpdates) {
        const { id, isNew, ...fields } = upd;
        if (id && !isNew) {
          const { error } = await supabase.from('ingredients').update(fields).eq('id', id);
          if (error) throw error;
        } else if (id && isNew) {
          const { error } = await supabase.from('ingredients').upsert({ id, brand_id: brandId, ...fields }, { onConflict: 'id' });
          if (error) throw error;
        } else {
          const { error } = await supabase.from('ingredients').insert({ ...fields, brand_id: brandId });
          if (error) throw error;
        }
      }

      // 2. Fetch fresh unit_cost for all items to compute exact total_cost
      const ingIds = items.map(i => i.ingredient_id).filter(Boolean);
      const { data: ingRows } = ingIds.length
        ? await supabase.from('ingredients').select('id, unit_cost').in('id', ingIds)
        : { data: [] };
      const costMap = new Map((ingRows || []).map(r => [r.id, Number(r.unit_cost) || 0]));
      const totalCost = Math.round(
        items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (costMap.get(it.ingredient_id) || 0), 0)
      );
      const portionCost = yieldPortions > 0 ? Math.round(totalCost / yieldPortions) : totalCost;

      // 3. Upsert recipe (also sync suggested_price if available)
      let recipeSuggestedPrice = newPrice !== undefined && newPrice !== null ? Number(newPrice) : null;
      if (recipeSuggestedPrice === null && productId) {
        const { data: prodForSuggested } = await supabase.from('products').select('price').eq('id', productId).single();
        if (prodForSuggested?.price) recipeSuggestedPrice = Number(prodForSuggested.price);
      }

      let savedRecipeId = recipeId;
      if (savedRecipeId) {
        const { error } = await supabase
          .from('recipes')
          .update({ name, total_cost: totalCost, ...(recipeSuggestedPrice !== null ? { suggested_price: recipeSuggestedPrice } : {}) })
          .eq('id', savedRecipeId);
        if (error) throw error;
      } else {
        const { data: insRec, error } = await supabase
          .from('recipes')
          .insert({ brand_id: brandId, name, total_cost: totalCost, ...(recipeSuggestedPrice !== null ? { suggested_price: recipeSuggestedPrice } : {}) })
          .select('id')
          .single();
        if (error) throw error;
        savedRecipeId = insRec.id;
      }

      // 4. Replace recipe_ingredients
      await supabase.from('recipe_ingredients').delete().eq('recipe_id', savedRecipeId);
      if (items.length > 0) {
        const rows = items.map(it => ({
          recipe_id: savedRecipeId,
          ingredient_id: it.ingredient_id,
          quantity: Number(it.quantity) || 0
        }));
        const { error } = await supabase.from('recipe_ingredients').insert(rows);
        if (error) throw error;
      }

      // 5. Link product & recalculate cost/margin (and optional price)
      let updatedProduct = null;
      if (productId) {
        const { data: curProd } = await supabase.from('products').select('price').eq('id', productId).single();
        const priceToUse = newPrice !== undefined && newPrice !== null ? Number(newPrice) : Number(curProd?.price || 0);
        const margin = priceToUse > 0 ? Number((((priceToUse - portionCost) / priceToUse) * 100).toFixed(2)) : 0;
        const { data: updProd, error } = await supabase
          .from('products')
          .update({
            recipe_id: savedRecipeId,
            cost: portionCost,
            margin,
            ...(newPrice !== undefined ? { price: priceToUse } : {}),
            ...(productName ? { name: productName } : {}),
            ...(productDescription ? { description: productDescription } : {}),
            ...(categoryId ? { category_id: categoryId } : {})
          })
          .eq('id', productId)
          .select('id, name, price, cost, margin, recipe_id')
          .single();
        if (error) throw error;
        updatedProduct = updProd;
      }

      for (const gid of deleteModifierGroupIds) {
        await supabase.from('modifier_options').delete().eq('group_id', gid);
        await supabase.from('modifier_groups').delete().eq('id', gid);
      }

      return res.status(200).json({
        success: true,
        recipeId: savedRecipeId,
        totalCost,
        portionCost,
        product: updatedProduct
      });
    }

    if (req.query?.action === 'update-delivery-pricing') {
      const radiusKm = Number(req.query?.radius_km ?? 6);
      const baseFee = Number(req.query?.base_fee ?? 5000);
      const baseDistanceKm = Number(req.query?.base_distance_km ?? 2);
      const extraKmFee = Number(req.query?.extra_km_fee ?? 2000);
      const freeDistanceM = Number(req.query?.free_distance_m ?? 0);

      const { data, error } = await supabase
        .from('locations')
        .update({
          delivery_radius_km: radiusKm,
          delivery_fee: baseFee,
          base_delivery_distance_km: baseDistanceKm,
          extra_km_fee: extraKmFee,
          delivery_pricing_rules: {
            version: 2,
            enabled: true,
            freeDistanceM,
            baseDistanceM: Math.round(baseDistanceKm * 1000),
            baseFee,
            extraKmFee,
            extraKmMode: 'started',
            maxDistanceM: Math.round(radiusKm * 1000)
          },
          updated_at: new Date().toISOString()
        })
        .eq('id', locationId)
        .select('id, name, delivery_radius_km, delivery_fee, base_delivery_distance_km, extra_km_fee, delivery_pricing_rules')
        .single();

      if (error) throw error;
      return res.status(200).json({ success: true, hasServiceKey: Boolean(SUPABASE_SERVICE_KEY), location: data });
    }

    if (req.query?.action === 'create-bento-nikkei') {
      const soupExtraGroupId = 'b0000b30-0000-4000-a000-000000000001';
      const soupExtraOptionId = 'b0000b31-0000-4000-a000-000000000001';
      const nikkeiId = 'b0000b27-0000-4000-a000-000000000027';

      const { error: gErr } = await supabase.from('modifier_groups').upsert(
        {
          id: soupExtraGroupId,
          brand_id: brandId,
          name: '🥣 ¿Agregas Sopa del Día?',
          description: 'Opcional · Agrega la sopita casera del día (16 oz) por $3.000',
          is_required: false,
          min_select: 0,
          max_select: 1,
          allow_quantity: false
        },
        { onConflict: 'id' }
      );
      if (gErr) throw gErr;

      const { error: oErr } = await supabase.from('modifier_options').upsert(
        {
          id: soupExtraOptionId,
          group_id: soupExtraGroupId,
          name: '🥣 Sopita del Día (16 oz)',
          price: 3000,
          sort_order: 1,
          is_active: true,
          stock_status: 'in'
        },
        { onConflict: 'id' }
      );
      if (oErr) throw oErr;

      const nikkeiData = {
        id: nikkeiId,
        brand_id: brandId,
        category_id: 'b0000c01-0000-4000-a000-000000000001',
        name: 'Bento Nikkei',
        price: 15000,
        description:
          'Cubos de pollo glaseados en miel mostaza con cilantro fresco picado, sobre arroz tipo oriental con salsa negra y fideos de arroz crocantes, acompañado de ensalada fresca de lechuga, tomate, cebolla y aguacate. 🥤 Incluye panelada de limón bien fría (bebida de la casa).',
        image_url: null,
        is_active: true,
        stock_status: 'in',
        subcategory: 'Bentos Ejecutivos',
        sort_order: 1,
        tags: ['bento', 'ejecutivo', 'pollo', 'nikkei'],
        modifier_groups: [
          'b0000b20-0000-4000-a000-000000000001', // 🥤 Bebida de la Casa Incluida
          soupExtraGroupId                       // 🥣 ¿Agregas Sopa del Día? (+$3.000)
        ]
      };

      const { data: product, error: pErr } = await supabase
        .from('products')
        .upsert(nikkeiData, { onConflict: 'id' })
        .select('id, name, price, category_id, subcategory, is_active, stock_status, modifier_groups')
        .single();
      if (pErr) throw pErr;

      const { error: lErr } = await supabase.from('location_product_status').upsert(
        {
          location_id: locationId,
          product_id: nikkeiId,
          is_active: true,
          stock_status: 'in'
        },
        { onConflict: 'location_id,product_id' }
      );
      if (lErr) throw lErr;

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        soupExtraGroupId,
        product
      });
    }

    if (req.query?.action === 'reorganize-catalog') {
      const catEjecutivosId = 'b0000c07-0000-4000-a000-000000000007';
      const catArrocesId = 'b0000c08-0000-4000-a000-000000000008';
      const catBowlsId = '6316a6dc-8a4c-4cc1-874b-4f3d362ed635';
      const catEspecialesId = 'b0000c01-0000-4000-a000-000000000001';

      const sharedProteinGroupId = '8f582795-7202-4232-8efc-cc8ac425f982';
      const chopSalsaGroupId = 'e7ee2ed3-466f-4818-b7b5-dd3683e275c4';
      const tayronaSalsaGroupId = 'cc736435-53dc-42cd-b654-adb4d0fe8dd0';
      const nikkeiSalsaGroupId = 'b0000b32-0000-4000-a000-000000000001';
      const drinkIncludedGroupId = 'b0000b20-0000-4000-a000-000000000001';
      const soupExtraGroupId = 'b0000b30-0000-4000-a000-000000000001';
      const arrocesExtrasGroupId = 'b0000b33-0000-4000-a000-000000000001';
      const tunaProteinGroupId = 'b0000b34-0000-4000-a000-000000000001';
      const freshProteinGroupId = 'b0000b35-0000-4000-a000-000000000001';

      const log = { categories: [], productsUpdated: [], deletedProducts: [], archivedProducts: [], deletedGroups: [] };

      // 1. Categorías nuevas y reordenamiento
      const categoriesToUpsert = [
        {
          id: catEjecutivosId,
          brand_id: brandId,
          name: 'Bentos Ejecutivos',
          slug: 'bentos-ejecutivos',
          icon: 'fluent-emoji:bento-box',
          banner_title: 'Bentos Ejecutivos',
          banner_description: 'Almuerzos ejecutivos siempre disponibles con bebida de la casa incluida. Sopa opcional +$3.000.',
          accent_color: '#bc0e0e',
          tint_class: 'bg-white',
          sort_order: 1,
          is_active: true,
          available_from: null,
          available_to: null
        },
        {
          id: catArrocesId,
          brand_id: brandId,
          name: 'Arroces & Mazorcadas',
          slug: 'arroces-mazorcadas',
          icon: 'fluent-emoji:curry-rice',
          banner_title: 'Arroces & Mazorcadas',
          banner_description: 'Arroces criollos y mazorcadas de la casa disponibles todos los días.',
          accent_color: '#bc0e0e',
          tint_class: 'bg-white',
          sort_order: 2,
          is_active: true,
          available_from: null,
          available_to: null
        }
      ];

      for (const cat of categoriesToUpsert) {
        const { error } = await supabase.from('categories').upsert(cat, { onConflict: 'id' });
        if (error) throw error;
        log.categories.push(cat.name);
      }

      // Actualizar orden y nombre de categorías existentes (Pastas & Ramen intacta en productos)
      await supabase.from('categories').update({ sort_order: 3 }).eq('id', catBowlsId);
      await supabase.from('categories').update({
        name: 'Especiales del Día',
        banner_title: 'Especiales del Día',
        banner_description: 'Platos caseros y especiales de temporada disponibles en fechas seleccionadas.',
        sort_order: 4
      }).eq('id', catEspecialesId);
      await supabase.from('categories').update({ sort_order: 5 }).eq('id', 'b0000c03-0000-4000-a000-000000000003');
      await supabase.from('categories').update({ sort_order: 6 }).eq('id', 'b0000c06-0000-4000-a000-000000000006');
      await supabase.from('categories').update({ sort_order: 7 }).eq('id', 'c0000002-0000-4000-a000-000000000002');

      // 2. Modificadores para Bentos Ejecutivos (Proteína $0, Salsa default $0 / otras +$1.500)
      await supabase.from('modifier_groups').update({
        name: '🍗 Elige tu Proteína',
        description: 'Pollo o Cerdo sin costo adicional'
      }).eq('id', sharedProteinGroupId);

      const newGroups = [
        {
          id: nikkeiSalsaGroupId,
          brand_id: brandId,
          name: '🍶 Bento Nikkei · Elige tu Salsa',
          description: 'Viene con Miel Mostaza y cilantro incluida; cambiar a otro estilo cuesta +$1.500',
          is_required: true,
          min_select: 1,
          max_select: 1,
          allow_quantity: false
        },
        {
          id: arrocesExtrasGroupId,
          brand_id: brandId,
          name: '🍖 Extras para tu Arroz o Mazorcada',
          description: 'Agrega más proteína, salchicha o queso a tu plato',
          is_required: false,
          min_select: 0,
          max_select: 4,
          allow_quantity: false
        },
        {
          id: tunaProteinGroupId,
          brand_id: brandId,
          name: '🐟 Elige tu Proteína',
          description: 'Atún original o cámbialo por Pollo al wok o Cerdo sin costo extra',
          is_required: true,
          min_select: 1,
          max_select: 1,
          allow_quantity: false
        },
        {
          id: freshProteinGroupId,
          brand_id: brandId,
          name: '🍗 Elige tu Proteína',
          description: 'Pollo al wok por defecto, o elige Cerdo o Atún rallado',
          is_required: true,
          min_select: 1,
          max_select: 1,
          allow_quantity: false
        }
      ];

      for (const g of newGroups) {
        const { error } = await supabase.from('modifier_groups').upsert(g, { onConflict: 'id' });
        if (error) throw error;
      }

      const newOptions = [
        // Nikkei Salsas
        { id: 'b0000b32-0001-4000-a000-000000000001', group_id: nikkeiSalsaGroupId, name: 'Miel Mostaza con cilantro (Original)', price: 0, sort_order: 1, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0001-4000-a000-000000000002', group_id: nikkeiSalsaGroupId, name: 'Finas hierbas con miel-mostaza', price: 1500, sort_order: 2, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0001-4000-a000-000000000003', group_id: nikkeiSalsaGroupId, name: 'Salsa de champiñones', price: 1500, sort_order: 3, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0001-4000-a000-000000000004', group_id: nikkeiSalsaGroupId, name: 'BBQ con toque oriental', price: 1500, sort_order: 4, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0001-4000-a000-000000000005', group_id: nikkeiSalsaGroupId, name: 'Salteado al wok', price: 1500, sort_order: 5, is_active: true, stock_status: 'in' },

        // Chop Boku salsas extra (+$1.500)
        { id: 'b0000b32-0002-4000-a000-000000000001', group_id: chopSalsaGroupId, name: 'Miel Mostaza con cilantro', price: 1500, sort_order: 3, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0002-4000-a000-000000000002', group_id: chopSalsaGroupId, name: 'BBQ con toque oriental', price: 1500, sort_order: 4, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0002-4000-a000-000000000003', group_id: chopSalsaGroupId, name: 'Salteado al wok', price: 1500, sort_order: 5, is_active: true, stock_status: 'in' },

        // Bento Tayrona salsas extra (+$1.500)
        { id: 'b0000b32-0003-4000-a000-000000000001', group_id: tayronaSalsaGroupId, name: 'Miel Mostaza con cilantro', price: 1500, sort_order: 3, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0003-4000-a000-000000000002', group_id: tayronaSalsaGroupId, name: 'Finas hierbas con miel-mostaza', price: 1500, sort_order: 4, is_active: true, stock_status: 'in' },
        { id: 'b0000b32-0003-4000-a000-000000000003', group_id: tayronaSalsaGroupId, name: 'Salsa de champiñones', price: 1500, sort_order: 5, is_active: true, stock_status: 'in' },

        // Extras Arroces & Mazorcadas
        { id: 'b0000b33-0001-4000-a000-000000000001', group_id: arrocesExtrasGroupId, name: '🍗 Extra Pollo desmechado / salteado', price: 5000, sort_order: 1, is_active: true, stock_status: 'in' },
        { id: 'b0000b33-0001-4000-a000-000000000002', group_id: arrocesExtrasGroupId, name: '🥩 Extra Carne / Cerdo', price: 5000, sort_order: 2, is_active: true, stock_status: 'in' },
        { id: 'b0000b33-0001-4000-a000-000000000003', group_id: arrocesExtrasGroupId, name: '🌭 Extra Salchicha', price: 3500, sort_order: 3, is_active: true, stock_status: 'in' },
        { id: 'b0000b33-0001-4000-a000-000000000004', group_id: arrocesExtrasGroupId, name: '🧀 Extra Queso rallado', price: 3000, sort_order: 4, is_active: true, stock_status: 'in' },

        // Tuna Dynamite proteínas
        { id: 'b0000b34-0001-4000-a000-000000000001', group_id: tunaProteinGroupId, name: '🐟 Atún (Original)', price: 0, sort_order: 1, is_active: true, stock_status: 'in' },
        { id: 'b0000b34-0001-4000-a000-000000000002', group_id: tunaProteinGroupId, name: '🍗 Pollo al wok', price: 0, sort_order: 2, is_active: true, stock_status: 'in' },
        { id: 'b0000b34-0001-4000-a000-000000000003', group_id: tunaProteinGroupId, name: '🥩 Cerdo', price: 0, sort_order: 3, is_active: true, stock_status: 'in' },

        // Boku Fresh proteínas (sin salmón, pollo al wok por defecto)
        { id: 'b0000b35-0001-4000-a000-000000000001', group_id: freshProteinGroupId, name: '🍗 Pollo al wok (Original)', price: 0, sort_order: 1, is_active: true, stock_status: 'in' },
        { id: 'b0000b35-0001-4000-a000-000000000002', group_id: freshProteinGroupId, name: '🥩 Cerdo', price: 0, sort_order: 2, is_active: true, stock_status: 'in' },
        { id: 'b0000b35-0001-4000-a000-000000000003', group_id: freshProteinGroupId, name: '🐟 Atún rallado', price: 0, sort_order: 3, is_active: true, stock_status: 'in' }
      ];

      for (const opt of newOptions) {
        const { error } = await supabase.from('modifier_options').upsert(opt, { onConflict: 'id' });
        if (error) throw error;
      }

      // 3. Mover y actualizar los 3 Bentos Ejecutivos
      const executiveUpdates = [
        {
          id: 'b0000b27-0000-4000-a000-000000000027', // Bento Nikkei
          data: {
            category_id: catEjecutivosId,
            subcategory: 'Bentos Ejecutivos',
            sort_order: 1,
            is_active: true,
            stock_status: 'in',
            modifier_groups: [sharedProteinGroupId, nikkeiSalsaGroupId, drinkIncludedGroupId, soupExtraGroupId]
          }
        },
        {
          id: 'a89aeba7-d822-4e3b-af03-20edada94616', // Bento Tayrona
          data: {
            category_id: catEjecutivosId,
            subcategory: 'Bentos Ejecutivos',
            sort_order: 2,
            is_active: true,
            stock_status: 'in',
            description: 'Cerdo o pollo preparado a la BBQ con toque oriental o salteado al wok, con cebollín y champiñones salteados al ajillo sobre arroz blanco. Acompañado de ensalada acevichada de mango y patacones en monedas. 🥤 Incluye bebida de la casa (sopa opcional +$3.000).',
            modifier_groups: [sharedProteinGroupId, tayronaSalsaGroupId, drinkIncludedGroupId, soupExtraGroupId]
          }
        },
        {
          id: '37aba4fb-1226-4d75-998a-ff09b809cc71', // Chop Boku
          data: {
            category_id: catEjecutivosId,
            subcategory: 'Bentos Ejecutivos',
            sort_order: 3,
            is_active: true,
            stock_status: 'in',
            description: 'Cubos de pollo o cerdo con finas hierbas y miel-mostaza o con salsa de champiñones. Incluye cebolla roja encurtida, arroz, chop suey de verduras con brócoli y papitas en cascos doradas. 🥤 Incluye bebida de la casa (sopa opcional +$3.000).',
            modifier_groups: [sharedProteinGroupId, chopSalsaGroupId, drinkIncludedGroupId, soupExtraGroupId]
          }
        }
      ];

      for (const item of executiveUpdates) {
        const { error } = await supabase.from('products').update(item.data).eq('id', item.id);
        if (error) throw error;
        await supabase.from('location_product_status').upsert(
          { location_id: locationId, product_id: item.id, is_active: true, stock_status: 'in' },
          { onConflict: 'location_id,product_id' }
        );
        log.productsUpdated.push(item.id);
      }

      // 4. Mover Arroz con Pollo y Mazorcada a Arroces & Mazorcadas
      const arrocesUpdates = [
        {
          id: 'b0000b21-0000-4000-a000-000000000021', // Arroz con Pollo Criollo
          data: {
            category_id: catArrocesId,
            subcategory: 'Arroces & Mazorcadas',
            sort_order: 1,
            modifier_groups: [arrocesExtrasGroupId, soupExtraGroupId]
          }
        },
        {
          id: 'b0000b22-0000-4000-a000-000000000022', // Mazorcada de la Casa
          data: {
            category_id: catArrocesId,
            subcategory: 'Arroces & Mazorcadas',
            sort_order: 2,
            modifier_groups: [arrocesExtrasGroupId, soupExtraGroupId]
          }
        }
      ];

      for (const item of arrocesUpdates) {
        const { error } = await supabase.from('products').update(item.data).eq('id', item.id);
        if (error) throw error;
        log.productsUpdated.push(item.id);
      }

      // 5. Migrar bowls/pokes desde Bentos Caseros hacia BOKU Bowls
      const migrateToBowls = [
        { id: '17633d36-ddd9-4334-940b-cf57b6fba825', sub: 'Bowls Wok & Calientes' }, // Bento Yakimeshi
        { id: 'b0000b19-0000-4000-a000-000000000020', sub: 'Bowls Poke Fresco' },     // Bento Hawaiano
        { id: 'b0000b12-0000-4000-a000-000000000002', sub: 'Bowls Wok & Calientes' }, // Bento Tex-Mex
        { id: 'b0000b18-0000-4000-a000-000000000018', sub: 'Bowls Poke Fresco' },     // Bento Mediterráneo
        { id: 'b0000b15-0000-4000-a000-000000000005', sub: 'Bowls Wok & Calientes' }  // Bento Urodaki
      ];
      for (const b of migrateToBowls) {
        const { error } = await supabase
          .from('products')
          .update({ category_id: catBowlsId, subcategory: b.sub })
          .eq('id', b.id);
        if (error) throw error;
        log.productsUpdated.push(b.id);
      }

      // 6. Actualizar Tuna Dynamite (opción de cambiar proteína) y Salmón Fresh -> Boku Fresh (sin salmón, pollo al wok por defecto)
      await supabase.from('products').update({
        name: 'Tuna Dynamite',
        modifier_groups: [
          tunaProteinGroupId,
          'f6513689-6046-43e3-aade-48239cd66bb2',
          'b0000d14-0000-4000-a000-000000000002',
          '490b9c6f-2cf4-400b-af13-311c847e8cc4',
          'b0000d14-0000-4000-a000-000000000008'
        ]
      }).eq('id', 'e53d40e1-d32e-41b6-a399-263036cc1ec7');
      log.productsUpdated.push('e53d40e1-d32e-41b6-a399-263036cc1ec7');

      await supabase.from('products').update({
        name: 'Boku Fresh',
        description: 'Pollo al wok por defecto (o cámbialo por cerdo o atún rallado) sobre arroz sushi shari avinagrado, acompañado de láminas de rábano curadas al limón y vinagre, mango dulce de temporada, pepino en rodajas finas, brotes tiernos germinados (microgreens), semillas de girasol tostadas y ajonjolí blanco con aderezo Ponzu cítrico artesanal.',
        modifier_groups: [
          freshProteinGroupId,
          'f6513689-6046-43e3-aade-48239cd66bb2',
          'b0000d14-0000-4000-a000-000000000002',
          '490b9c6f-2cf4-400b-af13-311c847e8cc4',
          'b0000d14-0000-4000-a000-000000000008'
        ]
      }).eq('id', 'd07007ec-761b-4f40-bad5-799c1154b9ab');
      log.productsUpdated.push('d07007ec-761b-4f40-bad5-799c1154b9ab');

      // 7. Eliminar platos muertos confirmados (12 huérfanos: desayunos, kids, postres + Bento Criollo Antioqueño)
      const productsToDelete = [
        'b0000b11-0000-4000-a000-000000000001', // Bento Criollo Antioqueño (La Paisa)
        'b0000f10-0000-4000-a000-000000000004', // BOKU Atatakai
        'b0000f20-0000-4000-a000-000000000001', // Kids Combo BOKU
        'b0000f20-0000-4000-a000-000000000002', // Mini BokuCakes Kids
        'b0000f10-0000-4000-a000-000000000001', // Wrap BOKU
        'b0000f40-0000-4000-a000-000000000003', // Milk Mochi BOKU
        'b0000f10-0000-4000-a000-000000000003', // Combo Tamago Toast BOKU
        'b0000f40-0000-4000-a000-000000000004', // Dorayaki Japonés BOKU
        'b0000f10-0000-4000-a000-000000000002', // BokuCakes
        'b0000f40-0000-4000-a000-000000000005', // Gota de Rocío de Páramo
        'b0000f40-0000-4000-a000-000000000001', // Mousse de Chocolate & Aguacate
        'b0000f40-0000-4000-a000-000000000006', // Gelatina Mosaico Frutal BOKU
        'b0000f40-0000-4000-a000-000000000002'  // Trufas Fit de Cocoa & Semillas
      ];

      for (const pid of productsToDelete) {
        await supabase.from('location_product_status').delete().eq('product_id', pid);
        const { error: delErr } = await supabase.from('products').delete().eq('id', pid);
        if (delErr) {
          // Si tiene historial de pedidos (FK), desactivarlo y quitarle categoría para que no estorbe
          await supabase.from('products').update({ is_active: false, stock_status: 'out', category_id: null }).eq('id', pid);
          log.archivedProducts.push({ id: pid, reason: delErr.message });
        } else {
          log.deletedProducts.push(pid);
        }
      }

      // 8. Limpiar grupos de modificadores huérfanos que ya no usa ningún producto
      const groupsToDelete = [
        'd4ad42a5-aeea-4a9f-9aa6-6cfd7b5a71c3', // Viejo Chop Boku · Elige tu almuerzo (+$2.000)
        '9a7a2ae0-4cdf-4219-9202-e24e5dcad85c', // Estilo de Preparación del Salmón
        'b0000c20-0000-4000-a000-000000000005', // Bebida Kids
        'b0000c30-0000-4000-a000-000000000001', // Wrap bebida
        'b0000c20-0000-4000-a000-000000000003', // Desayuno bebida
        'b0000c30-0000-4000-a000-000000000002', // Adiciones Wrap
        'b0000c30-0000-4000-a000-000000000003', // Antojos
        'b0000c30-0000-4000-a000-000000000005', // Toppings BokuCakes
        'b0000c30-0000-4000-a000-000000000006', // Antojos Salados & Dulces
        'b0000c20-0000-4000-a000-000000000004', // Adiciones Desayuno
        'b0000c30-0000-4000-a000-000000000007', // Adiciones Atatakai
        'b0000c40-0000-4000-a000-000000000001'  // Adiciones Criollas Paisas
      ];

      for (const gid of groupsToDelete) {
        await supabase.from('modifier_options').delete().eq('group_id', gid);
        const { error: gDelErr } = await supabase.from('modifier_groups').delete().eq('id', gid);
        if (!gDelErr) log.deletedGroups.push(gid);
      }

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        log
      });
    }

    if (req.query?.action === 'catalog-cleanup-phase2') {
      const catArrocesId = 'b0000c08-0000-4000-a000-000000000008';
      const log = { moved: [], deletedProducts: [], archivedProducts: [], cleanedModifierOptions: [], deletedGroups: [] };

      // 1. Mover Yakimeshi a Arroces & Mazorcadas
      const { error: yErr } = await supabase
        .from('products')
        .update({
          category_id: catArrocesId,
          subcategory: 'Arroces & Mazorcadas',
          sort_order: 2
        })
        .eq('id', '17633d36-ddd9-4334-940b-cf57b6fba825');
      if (yErr) throw yErr;
      log.moved.push('Bento Yakimeshi -> Arroces & Mazorcadas');

      // 2. Eliminar (o archivar fuera de carta si tienen FK en order_items) bebidas y snacks descartados
      const toRemove = [
        // Bebidas a borrar
        'b0000b01-0000-4000-a000-000000000006', // Soda Té Pop Frutos Azules
        'b0000b01-0000-4000-a000-000000000004', // Choco-Milo Power
        'b0000b01-0000-4000-a000-000000000007', // Milo Caliente Espumoso
        'b0000009-0000-4000-a000-000000000009', // Refajo Cola y Pola
        'b0000007-0000-4000-a000-000000000007', // Cerveza Club Colombia Dorada
        'b0000008-0000-4000-a000-000000000008', // Cerveza Reds Rose
        'b0000005-0000-4000-a000-000000000005', // Té Hatsu en Caja (200 ml)
        'b0000010-0000-4000-a000-000000000010', // Té Hatsu en Lata (250 ml)
        'b0000006-0000-4000-a000-000000000006', // Mr Tea en Lata (310 ml)
        // Snacks a borrar (solo quedan Papas a la Francesa y Nuggets)
        'b0000f30-0000-4000-a000-000000000001', // Empanaditas BOKU
        'b0000f30-0000-4000-a000-000000000004'  // Hummus Casero con Pan Pita
      ];

      for (const pid of toRemove) {
        await supabase.from('location_product_status').delete().eq('product_id', pid);
        const { error: delErr } = await supabase.from('products').delete().eq('id', pid);
        if (delErr) {
          await supabase.from('products').update({ is_active: false, stock_status: 'out', category_id: null }).eq('id', pid);
          log.archivedProducts.push({ id: pid, reason: delErr.message });
        } else {
          log.deletedProducts.push(pid);
        }
      }

      // 3. Limpiar opciones muertas (Té Hatsu, Mr Tea, Cerveza) dentro de los modificadores de bebidas activas
      const drinkGroupsToClean = [
        'b0000b20-0000-4000-a000-000000000001', // 🥤 Bebida de la Casa Incluida
        'b0000d14-0000-4000-a000-000000000008'  // 🥤 Acompáñalo con Bebida
      ];
      const { data: drinkOpts } = await supabase
        .from('modifier_options')
        .select('id, name, group_id')
        .in('group_id', drinkGroupsToClean);

      for (const opt of drinkOpts || []) {
        if (/hatsu|mr\s*tea|cerveza|club\s*colombia|reds|refajo/i.test(opt.name || '')) {
          const { error: optDelErr } = await supabase.from('modifier_options').delete().eq('id', opt.id);
          if (optDelErr) {
            await supabase.from('modifier_options').update({ is_active: false, stock_status: 'out' }).eq('id', opt.id);
          }
          log.cleanedModifierOptions.push(opt.name);
        }
      }

      // 4. Eliminar grupos de sabores de Hatsu y Mr Tea que ya no existen
      const deadFlavorGroups = [
        '58725cd3-1199-4cf4-b773-36cd291d4971', // Sabor Té Hatsu
        '58725cd3-1199-4cf4-b773-36cd291d4972', // Sabor Mr Tea
        '58725cd3-1199-4cf4-b773-36cd291d4973'  // Sabor Té Hatsu Lata
      ];
      for (const gid of deadFlavorGroups) {
        await supabase.from('modifier_options').delete().eq('group_id', gid);
        const { error: gErr } = await supabase.from('modifier_groups').delete().eq('id', gid);
        if (!gErr) log.deletedGroups.push(gid);
      }

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        log
      });
    }

    if (req.query?.action === 'catalog-cleanup-phase3') {
      const log = { renamed: [], removed: [], archived: [], categoryUpdated: [] };

      // 1. Renombres confirmados
      const renames = [
        { id: '17633d36-ddd9-4334-940b-cf57b6fba825', name: 'Yakimeshi Wok' },
        { id: 'b0000b12-0000-4000-a000-000000000002', name: 'Tex-Mex Bowl' },
        { id: 'b0000b19-0000-4000-a000-000000000020', name: 'Aloha Bowl' }
      ];
      for (const r of renames) {
        const { error } = await supabase.from('products').update({ name: r.name }).eq('id', r.id);
        if (error) throw error;
        log.renamed.push(r.name);
      }

      // 2. Sacar Bento Urodaki (borrar o archivar fuera de carta si tiene FK en order_items)
      const urodakiId = 'b0000b15-0000-4000-a000-000000000005';
      await supabase.from('location_product_status').delete().eq('product_id', urodakiId);
      const { error: uDelErr } = await supabase.from('products').delete().eq('id', urodakiId);
      if (uDelErr) {
        await supabase.from('products').update({ is_active: false, stock_status: 'out', category_id: null }).eq('id', urodakiId);
        log.archived.push({ id: urodakiId, reason: uDelErr.message });
      } else {
        log.removed.push(urodakiId);
      }

      // 3. Limpiar hero_featured_product_id viejo y dejar banner neutro en Especiales del Día
      const { data: espCat } = await supabase
        .from('categories')
        .select('visibility_config')
        .eq('id', 'b0000c01-0000-4000-a000-000000000001')
        .single();
      const nextVC = { ...(espCat?.visibility_config || {}) };
      delete nextVC.hero_featured_product_id;
      await supabase
        .from('categories')
        .update({
          banner_title: 'Especiales del Día',
          banner_description: 'Platos especiales por tiempo limitado · Revisa lo que incluye cada plato al seleccionarlo.',
          visibility_config: nextVC
        })
        .eq('id', 'b0000c01-0000-4000-a000-000000000001');
      log.categoryUpdated.push('Especiales del Día (banner neutro + spotlight dinámico)');

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        log
      });
    }

    if (req.query?.action === 'catalog-cleanup-phase4') {
      const catBowlsId = '6316a6dc-8a4c-4cc1-874b-4f3d362ed635';
      const log = { renamed: [], movedToBowls: [], updated: [], homeUpdated: false };

      // 1. Renombrar Bento Mediterráneo -> Mediterráneo Fresh Bowl
      await supabase
        .from('products')
        .update({ name: 'Mediterráneo Fresh Bowl' })
        .eq('id', 'b0000b18-0000-4000-a000-000000000018');
      log.renamed.push('Mediterráneo Fresh Bowl');

      // 2. Mover Frijolada, Birria, Bogotano y Mestizo a BOKU Bowls (bowls normales, pausados hasta que se prendan)
      const normalBowls = [
        { id: 'b0000b26-0000-4000-a000-000000000026', name: 'Bento Frijolada de la Casa' },
        { id: 'b0000b19-0000-4000-a000-000000000019', name: 'Birria Bowl' },
        { id: 'b0000b13-0000-4000-a000-000000000003', name: 'Bowl Bogotano (Goulash de Res & Puré)' },
        { id: 'b0000b14-0000-4000-a000-000000000004', name: 'Bowl Mestizo' }
      ];
      for (const b of normalBowls) {
        const { error } = await supabase
          .from('products')
          .update({
            category_id: catBowlsId,
            subcategory: 'Bowls Wok & Calientes'
          })
          .eq('id', b.id);
        if (error) throw error;
        log.movedToBowls.push(b.name);
      }

      // 3. Actualizar Tokyo Crunchy -> Pollo empanizado en panko (sin atún ni salmón)
      await supabase
        .from('products')
        .update({
          description:
            'Pechuga de pollo selecta apanada en panko dorado crocante al momento, acompañada de huevo artesanal estilo Nitamago de yema melosa curado en soya dulce, ensalada fresca de alga wakame con sésamo, jengibre encurtido de sushi (gari), tiras de pimentón asado al fuego, pepino fresco, ajonjolí mixto tostado y salsa Soy-Sesame de autor de la casa sobre arroz sushi shari o mix de verdes.',
          modifier_groups: [
            'f6513689-6046-43e3-aade-48239cd66bb2', // Base de tu Bowl
            'b0000d14-0000-4000-a000-000000000002', // Adición de Proteína Extra
            '490b9c6f-2cf4-400b-af13-311c847e8cc4', // Adiciones para tu Bowl
            'b0000d14-0000-4000-a000-000000000008'  // Acompáñalo con Bebida
          ]
        })
        .eq('id', 'b0000b02-0000-4000-a000-000000000002');
      // Limpiar grupo muerto de Preparación del Salmón (Tokyo Crunchy)
      await supabase.from('modifier_options').delete().eq('group_id', 'b0000b20-0000-4000-a000-000000000003');
      await supabase.from('modifier_groups').delete().eq('id', 'b0000b20-0000-4000-a000-000000000003');
      log.updated.push('Tokyo Crunchy -> Pollo empanizado en panko');

      // 4. Limpiar home_settings para quitar el subtítulo viejo que prometía sopa en Bento Nikkei
      const { error: hErr } = await supabase
        .from('home_settings')
        .update({
          hero_h1: '🍱 Bentos Ejecutivos desde $15.000',
          hero_subtitle: 'Almuerzos frescos y listos todos los días con bebida de la casa incluida (sopa opcional +$3.000).',
          updated_at: new Date().toISOString()
        })
        .eq('brand_id', brandId);
      if (!hErr) log.homeUpdated = true;

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        log
      });
    }

    if (req.query?.action === 'catalog-cleanup-phase5') {
      const sharedProteinId = '8f582795-7202-4232-8efc-cc8ac425f982';
      const extraProteinUpsellId = 'b0000d14-0000-4000-a000-000000000002';
      const drinkUpsellId = 'b0000d14-0000-4000-a000-000000000008';
      const mestizoProteinId = 'b0000a01-0000-4000-a000-000000000001';
      const log = { renamed: [], cleanedProducts: [], deletedGroups: [] };

      // 1. Renombrar los 4 bowls con apellido + limpiar sus modificadores (sin extras redundantes ni referencias rotas)
      const bowlUpdates = [
        {
          id: 'b0000b26-0000-4000-a000-000000000026',
          name: 'Paisa Crunch',
          modifier_groups: [sharedProteinId, extraProteinUpsellId, drinkUpsellId]
        },
        {
          id: 'b0000b13-0000-4000-a000-000000000003',
          name: 'Rolo Goulash',
          modifier_groups: [extraProteinUpsellId, drinkUpsellId]
        },
        {
          id: 'b0000b19-0000-4000-a000-000000000019',
          name: 'Birria Jalisco',
          modifier_groups: [extraProteinUpsellId, drinkUpsellId]
        },
        {
          id: 'b0000b14-0000-4000-a000-000000000004',
          name: 'Mestizo Wok',
          modifier_groups: [mestizoProteinId, extraProteinUpsellId, drinkUpsellId]
        }
      ];

      for (const b of bowlUpdates) {
        const { error } = await supabase
          .from('products')
          .update({ name: b.name, modifier_groups: b.modifier_groups })
          .eq('id', b.id);
        if (error) throw error;
        log.renamed.push(b.name);
      }

      // 2. Merge Yakimeshi Wok al grupo compartido de proteína (reemplaza el duplicado Proteína del Bento Yakimeshi)
      const { data: yaki } = await supabase
        .from('products')
        .select('modifier_groups')
        .eq('id', '17633d36-ddd9-4334-940b-cf57b6fba825')
        .single();
      const yakiMods = (yaki?.modifier_groups || [])
        .map(id => (id === 'dfa73774-57c7-4a2b-8797-c11d416aa5e4' ? sharedProteinId : id));
      await supabase
        .from('products')
        .update({ modifier_groups: Array.from(new Set(yakiMods)) })
        .eq('id', '17633d36-ddd9-4334-940b-cf57b6fba825');
      log.cleanedProducts.push('Yakimeshi Wok (merge proteína compartida)');

      // 3. Quitar Adiciones Tex-Mex de Aloha Bowl (no correspondía)
      const { data: aloha } = await supabase
        .from('products')
        .select('modifier_groups')
        .eq('id', 'b0000b19-0000-4000-a000-000000000020')
        .single();
      const alohaMods = (aloha?.modifier_groups || []).filter(id => id !== 'b0000c40-0000-4000-a000-000000000002');
      await supabase
        .from('products')
        .update({ modifier_groups: alohaMods })
        .eq('id', 'b0000b19-0000-4000-a000-000000000020');
      log.cleanedProducts.push('Aloha Bowl (removido Adiciones Tex-Mex)');

      // 4. Eliminar los 11 grupos 100% huérfanos + los 3 redundantes/duplicados (14 grupos en total)
      const groupsToDelete = [
        '34168125-b6e1-472d-aa2d-4ca75ab1917b', // Salsa de Acompañamiento
        'b0000c10-0000-4000-a000-000000000003', // Término del Atún
        'b0000c10-0000-4000-a000-000000000001', // Estilo de Preparación del Pollo
        'b0000c10-0000-4000-a000-000000000002', // Estilo de Preparación del Cerdo
        'b0000c10-0000-4000-a000-000000000004', // Estilo de Preparación de Tilapia / Merluza
        'b0000c30-0000-4000-a000-000000000004', // Sabor del Smoothie
        'b0000d14-0000-4000-a000-000000000007', // ¿Doble Base o Extra de Base?
        'b0000c40-0000-4000-a000-000000000003', // Adiciones Bogotanas
        'b0000c40-0000-4000-a000-000000000005', // Adiciones Urodaki
        'b0000c10-0000-4000-a000-000000000011', // Estilo del Pollo Crazy
        'b0000c10-0000-4000-a000-000000000012', // Estilo del Porky BOKU
        'dfa73774-57c7-4a2b-8797-c11d416aa5e4', // Duplicado: Proteína del Bento Yakimeshi
        'b0000c40-0000-4000-a000-000000000004', // Redundante: Adiciones Mestizas
        'b0000a02-0000-4000-a000-000000000002'  // Redundante: Tu Principio
      ];

      for (const gid of groupsToDelete) {
        await supabase.from('modifier_options').delete().eq('group_id', gid);
        const { error: gDelErr } = await supabase.from('modifier_groups').delete().eq('id', gid);
        if (!gDelErr) log.deletedGroups.push(gid);
      }

      return res.status(200).json({
        success: true,
        hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
        log
      });
    }

    // 1. RESTAURAR AL 100% EL BENTO TEX-MEX ORIGINAL (SIN TOCARLO NI MODIFICARLO)
    await supabase
      .from('products')
      .update({
        name: 'Bento Tex-Mex (Bowl Mexicano)',
        description: '¿Con antojo de algo diferente, fresco y lleno de sabor? Déjate tentar por nuestro Bento Tex Mex, servido sobre una base de arroz blanco aromatizado, frijoles negros, pico de gallo fresco, pimentón asado, totopos crocantes, crema agria y aguacate fresco en abanico. 🥑✨ 🍗 Elige tu proteína (bañada en salsa chipotle): Pollo a la plancha o Cerdo salteado. 🥣 ¡Viene en combo completo! Incluye Sopita de Tomate (16 oz) o Fruta + 🥤 Jugo del Día de la Casa (5 oz).',
        price: 22000,
        cost: 7262,
        margin: 66.99,
        stock_status: 'out',
        image_url: 'https://gqjfjtzsdpslwffbqqyw.supabase.co/storage/v1/object/public/products/zwktqo800ep_1792766015049.webp',
        is_active: false,
        tags: ['Lácteos', 'Proteico', 'bento', 'tex-mex'],
        modifier_groups: [
          'b0000a01-0000-4000-a000-000000000001',
          'b0000b20-0000-4000-a000-000000000002',
          'b0000b20-0000-4000-a000-000000000001',
          'b0000c40-0000-4000-a000-000000000002'
        ],
        recipe_id: 'ba000040-0000-4000-a000-000000000002',
        sort_order: 2,
        subcategory: 'Bentos Tradicionales & Fusión'
      })
      .eq('id', 'b0000b12-0000-4000-a000-000000000002');

    // 2. CREAR / ACTUALIZAR GRUPOS DE MODIFICADORES PARA EL BENTO HAWAIANO (UUID VÁLIDOS)
    const hawaianoModifierGroups = [
      {
        id: 'b0000a11-0000-4000-a000-000000000001',
        brand_id: brandId,
        name: '🍚 1. Elige tu Base',
        description: 'Arroz blanco suelto, 50/50 o 100% verdes',
        is_required: true,
        min_select: 1,
        max_select: 1,
        allow_quantity: false
      },
      {
        id: 'b0000a11-0000-4000-a000-000000000002',
        brand_id: brandId,
        name: '🍗 2. Elige tu Proteína',
        description: 'Pollo salteado jugoso o Cerdo salteado en su punto',
        is_required: true,
        min_select: 1,
        max_select: 1,
        allow_quantity: false
      },
      {
        id: 'b0000a11-0000-4000-a000-000000000003',
        brand_id: brandId,
        name: '🍍 3. Tu Toque Tropical',
        description: 'Piña fresca o Mango dulce en cubos',
        is_required: true,
        min_select: 1,
        max_select: 1,
        allow_quantity: false
      },
      {
        id: 'b0000a11-0000-4000-a000-000000000004',
        brand_id: brandId,
        name: '🥑 4. El Infaltable Cremoso',
        description: 'Aguacate fresco en abanico o Guacamole casero',
        is_required: true,
        min_select: 1,
        max_select: 1,
        allow_quantity: false
      }
    ];

    for (const group of hawaianoModifierGroups) {
      const { error: gErr } = await supabase.from('modifier_groups').upsert(group, { onConflict: 'id' });
      if (gErr) console.error('Error upserting group:', group.name, gErr);
    }

    // 3. OPCIONES DE MODIFICADORES PARA EL BENTO HAWAIANO (UUID VÁLIDOS)
    const hawaianoOptions = [
      // Bases
      {
        id: 'b0000a12-0001-4000-a000-000000000001',
        group_id: 'b0000a11-0000-4000-a000-000000000001',
        name: '🍚 Arroz blanco suelto',
        price: 0,
        sort_order: 1,
        is_active: true,
        stock_status: 'in'
      },
      {
        id: 'b0000a12-0001-4000-a000-000000000002',
        group_id: 'b0000a11-0000-4000-a000-000000000001',
        name: '🥗 50/50 (Mitad arroz y mitad mix de lechugas)',
        price: 0,
        sort_order: 2,
        is_active: true,
        stock_status: 'in'
      },
      {
        id: 'b0000a12-0001-4000-a000-000000000003',
        group_id: 'b0000a11-0000-4000-a000-000000000001',
        name: '🥬 100% Base de verdes (Mix de lechugas)',
        price: 0,
        sort_order: 3,
        is_active: true,
        stock_status: 'in'
      },
      // Proteínas
      {
        id: 'b0000a12-0002-4000-a000-000000000001',
        group_id: 'b0000a11-0000-4000-a000-000000000002',
        name: '🍗 Pollo salteado jugoso',
        price: 0,
        sort_order: 1,
        is_active: true,
        stock_status: 'in'
      },
      {
        id: 'b0000a12-0002-4000-a000-000000000002',
        group_id: 'b0000a11-0000-4000-a000-000000000002',
        name: '🥩 Cerdo salteado en su punto',
        price: 0,
        sort_order: 2,
        is_active: true,
        stock_status: 'in'
      },
      // Tropical
      {
        id: 'b0000a12-0003-4000-a000-000000000001',
        group_id: 'b0000a11-0000-4000-a000-000000000003',
        name: '🍍 Piña fresca en cubos',
        price: 0,
        sort_order: 1,
        is_active: true,
        stock_status: 'in'
      },
      {
        id: 'b0000a12-0003-4000-a000-000000000002',
        group_id: 'b0000a11-0000-4000-a000-000000000003',
        name: '🥭 Mango dulce en cubos',
        price: 0,
        sort_order: 2,
        is_active: true,
        stock_status: 'in'
      },
      // Cremoso
      {
        id: 'b0000a12-0004-4000-a000-000000000001',
        group_id: 'b0000a11-0000-4000-a000-000000000004',
        name: '🥑 Aguacate fresco en abanico',
        price: 0,
        sort_order: 1,
        is_active: true,
        stock_status: 'in'
      },
      {
        id: 'b0000a12-0004-4000-a000-000000000002',
        group_id: 'b0000a11-0000-4000-a000-000000000004',
        name: '🥑 Guacamole casero',
        price: 0,
        sort_order: 2,
        is_active: true,
        stock_status: 'in'
      }
    ];

    for (const opt of hawaianoOptions) {
      const { error: oErr } = await supabase.from('modifier_options').upsert(opt, { onConflict: 'id' });
      if (oErr) console.error('Error upserting option:', opt.name, oErr);
    }

    // 4. ACTUALIZAR MODIFICADOR DE SOPA INCLUIDA: "🥣 Crema de Espinaca casera (16 oz)"
    await supabase
      .from('modifier_options')
      .update({
        name: '🥣 Crema de Espinaca casera (16 oz)'
      })
      .eq('id', 'b0000b22-0000-4000-a000-000000000002');

    await supabase
      .from('modifier_groups')
      .update({
        description: 'Crema de Espinaca casera (16 oz) o Fruta fresca'
      })
      .eq('id', 'b0000b20-0000-4000-a000-000000000002');

    // 5. CREAR / ACTUALIZAR BENTO HAWAIANO (ESPECIAL DE HOY SÁBADO)
    const hawaianoId = 'b0000b19-0000-4000-a000-000000000020';
    const hawaianoData = {
      id: hawaianoId,
      brand_id: brandId,
      category_id: 'b0000c01-0000-4000-a000-000000000001',
      name: 'Bento Hawaiano (Ármalo a tu gusto)',
      price: 19000,
      description: 'Una explosión de frescura con ingredientes en su punto:\n\n1. Elige tu base: Arroz blanco suelto, 50/50 o 100% verdes. 🥬🍚\n2. Elige tu proteína: Pollo salteado jugoso 🍗 o Cerdo salteado en su punto 🥩.\n3. Tus toppings frescos: Tomates cherry dulces, pepino fresco en rodajas, bastones de zanahoria, tu toque tropical a elección (piña o mango) y el infaltable cremoso (aguacate en abanico o guacamole). 🥑🥭\n\n🥣 ¡Viene en combo completo! Incluye Crema de Espinaca casera (16 oz) o Fruta + 🥤 Jugo del Día de la Casa (5 oz).\n\n⏰ Disponible de 11:00 AM a 5:00 PM.',
      image_url: `${baseUrl}/brand/boku-bento-hawaiano.jpg`,
      is_active: true,
      stock_status: 'in',
      subcategory: 'El Bento del Día',
      sort_order: 1,
      tags: ['Fresco', 'Proteico', 'bento', 'hawaiano'],
      modifier_groups: [
        'b0000a11-0000-4000-a000-000000000001', // Base
        'b0000a11-0000-4000-a000-000000000002', // Proteína
        'b0000a11-0000-4000-a000-000000000003', // Toque Tropical
        'b0000a11-0000-4000-a000-000000000004', // Infaltable Cremoso
        'b0000b20-0000-4000-a000-000000000002', // Entrada Incluida (Crema de Espinaca / Fruta)
        'b0000b20-0000-4000-a000-000000000001', // Bebida de la Casa Incluida
        'b0000c40-0000-4000-a000-000000000002'  // Adiciones Opcionales
      ]
    };

    const { error: pErr } = await supabase.from('products').upsert(hawaianoData, { onConflict: 'id' });
    if (pErr) console.error('Error upserting product:', pErr);

    // 6. ACTUALIZAR BIRRIA BENTO (PASARLO A SEGUNDO PLANO O INACTIVO PARA HOY)
    await supabase
      .from('products')
      .update({
        is_active: false,
        stock_status: 'out',
        sort_order: 10
      })
      .eq('id', 'b0000b19-0000-4000-a000-000000000019');

    // 7. SINCRONIZAR LOCATION PRODUCT STATUS
    await supabase
      .from('location_product_status')
      .upsert([
        {
          location_id: locationId,
          product_id: hawaianoId,
          is_active: true,
          stock_status: 'in'
        },
        {
          location_id: locationId,
          product_id: 'b0000b19-0000-4000-a000-000000000019',
          is_active: false,
          stock_status: 'out'
        },
        {
          location_id: locationId,
          product_id: 'b0000b14-0000-4000-a000-000000000004',
          is_active: true,
          stock_status: 'in'
        },
        {
          location_id: locationId,
          product_id: 'b0000b12-0000-4000-a000-000000000002',
          is_active: false,
          stock_status: 'out'
        }
      ], { onConflict: 'location_id,product_id' });

    // 8. ACTUALIZAR HOME SETTINGS (PORTADA, HERO SUBTITLE Y DESTACADOS)
    const homeUpdate = {
      hero_h1: "🍍 ¡Hoy el almuerzo en BOKU BENTO trae toda la frescura! 🍍",
      hero_subtitle: "Bento Hawaiano (Ármalo a tu gusto): Elige tu base (Arroz blanco, 50/50 o mix de verdes), tu proteína (Pollo o Cerdo salteado), tus toppings frescos con toque tropical (Piña o Mango) y cremoso (Aguacate o Guacamole) por solo $19.000. 🥣 Incluye Crema de Espinaca casera (16 oz) o Fruta + 🥤 Jugo del Día (5 oz).",
      hero_images: [
        {
          img: `${baseUrl}/brand/boku-bento-hawaiano.jpg`,
          name: "Bento Hawaiano (Ármalo a tu gusto)",
          price: 19000
        }
      ],
      featured_items: [
        {
          img: `${baseUrl}/brand/boku-bento-hawaiano.jpg`,
          name: "Bento Hawaiano (Ármalo a tu gusto)",
          price: 19000,
          product_id: hawaianoId
        }
      ],
      updated_at: new Date().toISOString()
    };

    const { error: homeErr } = await supabase
      .from('home_settings')
      .update(homeUpdate)
      .eq('brand_id', brandId);

    if (homeErr) {
      console.error('Error updating home_settings:', homeErr);
      return res.status(500).json({ error: homeErr.message });
    }

    // 9. CONFIGURAR TARIFA DE DOMICILIO EN LA SEDE ($4.000)
    const parsedFee = req.query?.delivery_fee !== undefined 
      ? Number(req.query.delivery_fee) 
      : (req.query?.fee !== undefined ? Number(req.query.fee) : 4000);

    const locationUpdate = {
      delivery_fee: parsedFee
    };
    if (req.query?.radius !== undefined) {
      locationUpdate.delivery_radius_km = Number(req.query.radius);
    }

    const { error: locErr } = await supabase
      .from('locations')
      .update(locationUpdate)
      .eq('id', locationId);

    if (locErr) {
      console.error('Error updating location delivery fee:', locErr);
    }

    // 10. CONFIGURAR MÉTODOS DE PAGO OFICIALES (NEQUI, LLAVE BRE-B 3244402642, EFECTIVO, DATÁFONO)
    const methodsToUpsert = [
      {
        brand_id: brandId,
        name: 'Nequi / Llave Bre-B',
        type: 'digital_wallet',
        icon: 'solar:wallet-bold',
        is_active: true,
        details: {
          bank_name: 'Nequi / Llave Bre-B',
          account_number: '3244402642',
          account_type: 'Billetera Digital',
          holder_name: 'Boku Bento',
          bre_b_key: '3244402642',
          instructions: 'Transfiere a Nequi o con Llave Bre-B al 3244402642 y envía tu comprobante por WhatsApp.'
        }
      },
      {
        brand_id: brandId,
        name: 'Efectivo',
        type: 'cash',
        icon: 'solar:bill-check-bold',
        is_active: true,
        details: {
          instructions: 'Pagas al recibir tu pedido en efectivo.'
        }
      },
      {
        brand_id: brandId,
        name: 'Datáfono contra entrega',
        type: 'card',
        icon: 'solar:card-2-bold',
        is_active: true,
        details: {
          instructions: 'Cobro con datáfono inalámbrico al recibir tu pedido.'
        }
      }
    ];

    const { data: currentMethods } = await supabase
      .from('payment_methods')
      .select('id, name')
      .eq('brand_id', brandId);

    let pmResult = null;
    let pmError = null;

    if (!currentMethods || currentMethods.length === 0) {
      const res = await supabase.from('payment_methods').insert(methodsToUpsert).select();
      pmResult = res.data;
      pmError = res.error;
    } else {
      const nequiMethod = currentMethods.find(m => /nequi|bre-b|transfer/i.test(m.name));
      if (nequiMethod) {
        const res = await supabase
          .from('payment_methods')
          .update(methodsToUpsert[0])
          .eq('id', nequiMethod.id)
          .select();
        pmResult = res.data;
        pmError = res.error;
      } else {
        const res = await supabase
          .from('payment_methods')
          .insert([methodsToUpsert[0]])
          .select();
        pmResult = res.data;
        pmError = res.error;
      }
    }

    return res.status(200).json({
      success: true,
      hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
      hawaianoId,
      modifierGroups: hawaianoModifierGroups.map(g => g.name),
      delivery_fee: parsedFee,
      nequi: '3244402642',
      bre_b_key: '3244402642',
      message: `¡Bento Hawaiano (Ármalo a tu gusto) activado exitosamente para hoy sábado! Portada, modificadores (Base, Proteína, Tropical, Cremoso, Crema de Espinaca / Fruta, Bebida), tarifa de domicilio ($${parsedFee}) y pagos Nequi/Bre-B (3244402642) sincronizados.`
    });
  } catch (err) {
    console.error('Error:', err);
    return res.status(500).json({ error: err.message });
  }
}
