import { useCallback } from 'react';
import { supabase } from '../../config/supabase';
import { toast } from '../../components/Toast';

export function useFinanceActions({
  brandId,
  financialConfig,
  accounts,
  allReceivables,
  persistConfig,
  fetchFinancialOrders
}) {
  const setInitialBalance = useCallback(async ({
    openingDate = new Date().toISOString(),
    accountsBalances = {},
    initialReceivables = [],
    initialPayables = [],
  }) => {
    if (!financialConfig) return;

    const updatedAccounts = accounts.map(acc => {
      const initBal = Number(accountsBalances[acc.id] || 0);
      return { ...acc, initial_balance: initBal, balance: initBal };
    });

    const newLedgerEntries = [];
    const timestamp = openingDate || new Date().toISOString();

    updatedAccounts.forEach(acc => {
      if (acc.balance > 0) {
        newLedgerEntries.push({
          id: `leg_${Date.now()}_${acc.id}`,
          timestamp,
          type: 'credit',
          amount: acc.balance,
          accountId: acc.id,
          accountName: acc.name,
          category: 'Asiento de Apertura',
          concept: `Saldo Inicial en ${acc.name}`,
          balanceAfter: acc.balance
        });
      }
    });

    const formattedCustomReceivables = (initialReceivables || []).map((r, idx) => ({
      id: `rec_init_${Date.now()}_${idx}`,
      customerName: r.customerName || 'Cliente Histórico',
      customerPhone: r.phone || '',
      totalAmount: Number(r.amount || 0),
      paidAmount: 0,
      balanceDue: Number(r.amount || 0),
      notes: r.notes || 'Deuda anterior a ALUNA',
      createdAt: timestamp,
      ageDays: 30,
      agingCategory: 'warning',
      status: 'pending',
      isDiscarded: false
    }));

    const formattedPayables = (initialPayables || []).map((p, idx) => ({
      id: `pay_init_${Date.now()}_${idx}`,
      supplierName: p.supplierName || 'Distribuidora / Proveedor',
      amount: Number(p.amount || 0),
      balanceDue: Number(p.amount || 0),
      notes: p.notes || 'Factura previa por pagar',
      createdAt: timestamp,
      status: 'pending'
    }));

    const newFinConfig = {
      ...financialConfig,
      is_initialized: true,
      opening_balance: {
        date: timestamp,
        totalInitialCashOnHand: updatedAccounts.reduce((s, a) => s + a.balance, 0),
        totalInitialReceivables: formattedCustomReceivables.reduce((s, r) => s + r.balanceDue, 0),
        totalInitialPayables: formattedPayables.reduce((s, p) => s + p.balanceDue, 0),
      },
      accounts: updatedAccounts,
      custom_receivables: formattedCustomReceivables,
      payables: formattedPayables,
      ledger: [...newLedgerEntries, ...(financialConfig.ledger || [])]
    };

    await persistConfig(newFinConfig);
    toast.success('¡Balance de Apertura configurado con éxito! Tu patrimonio real está cargado.');
  }, [financialConfig, accounts, persistConfig]);

  const recordExpense = useCallback(async ({
    category,
    amount,
    description,
    accountId,
    beneficiary = '',
    receiptUrl = null
  }) => {
    if (!financialConfig) return;
    const expenseAmount = Number(amount || 0);
    if (expenseAmount <= 0) {
      toast.error('El monto del gasto debe ser mayor a 0');
      return;
    }

    const targetAccount = accounts.find(a => a.id === accountId) || accounts[0];
    const newAccountBalance = Math.max(0, Number(targetAccount.balance || 0) - expenseAmount);

    const updatedAccounts = accounts.map(a =>
      a.id === targetAccount.id ? { ...a, balance: newAccountBalance } : a
    );

    const newExpense = {
      id: `exp_${Date.now()}`,
      category,
      amount: expenseAmount,
      description,
      beneficiary,
      receiptUrl,
      accountId: targetAccount.id,
      accountName: targetAccount.name,
      date: new Date().toISOString()
    };

    const newLedgerEntry = {
      id: `leg_${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'debit',
      amount: expenseAmount,
      accountId: targetAccount.id,
      accountName: targetAccount.name,
      category: 'Gasto Operativo',
      concept: `Egreso: ${description} (${category})`,
      balanceAfter: newAccountBalance
    };

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      expenses: [newExpense, ...(financialConfig.expenses || [])],
      ledger: [newLedgerEntry, ...(financialConfig.ledger || [])]
    });
    toast.success(`Gasto de $${expenseAmount.toLocaleString('es-CO')} registrado en ${targetAccount.name}`);
  }, [financialConfig, accounts, persistConfig]);

  const updateExpense = useCallback(async ({
    expenseId,
    category,
    amount,
    description,
    accountId,
    beneficiary = '',
    date
  }) => {
    if (!financialConfig || !expenseId) return;
    const newAmount = Number(amount || 0);
    if (newAmount <= 0) {
      toast.error('El monto del gasto debe ser mayor a 0');
      return;
    }

    const currentExpenses = financialConfig.expenses || [];
    const existingExpense = currentExpenses.find(e => e.id === expenseId);
    if (!existingExpense) {
      toast.error('No se encontró el gasto a editar');
      return;
    }

    const oldAmount = Number(existingExpense.amount || 0);
    const oldAccountId = existingExpense.accountId;
    const targetAccountId = accountId || oldAccountId;

    const targetAccount = accounts.find(a => a.id === targetAccountId) || accounts[0];
    const oldAccount = accounts.find(a => a.id === oldAccountId) || accounts.find(a => a.name === existingExpense.accountName) || accounts[0];

    let updatedAccounts = [...accounts];
    if (oldAccount.id === targetAccount.id) {
      const diff = newAmount - oldAmount;
      const newBal = Number(oldAccount.balance || 0) - diff;
      updatedAccounts = updatedAccounts.map(a =>
        a.id === oldAccount.id ? { ...a, balance: newBal } : a
      );
    } else {
      const reimbursedBal = Number(oldAccount.balance || 0) + oldAmount;
      const deductedBal = Number(targetAccount.balance || 0) - newAmount;
      updatedAccounts = updatedAccounts.map(a => {
        if (a.id === oldAccount.id) return { ...a, balance: reimbursedBal };
        if (a.id === targetAccount.id) return { ...a, balance: deductedBal };
        return a;
      });
    }

    const updatedExpense = {
      ...existingExpense,
      category,
      amount: newAmount,
      description,
      beneficiary,
      accountId: targetAccount.id,
      accountName: targetAccount.name,
      date: date || existingExpense.date || new Date().toISOString()
    };

    const updatedExpenses = currentExpenses.map(e => (e.id === expenseId ? updatedExpense : e));

    const newLedgerEntry = {
      id: `leg_edit_${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'debit',
      amount: newAmount,
      accountId: targetAccount.id,
      accountName: targetAccount.name,
      category: 'Ajuste de Gasto',
      concept: `Edición de gasto: ${description} (${oldAccount.id !== targetAccount.id ? `Cambio de ${oldAccount.name} a ${targetAccount.name}` : 'Monto/concepto actualizado'})`,
      balanceAfter: updatedAccounts.find(a => a.id === targetAccount.id)?.balance || 0
    };

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      expenses: updatedExpenses,
      ledger: [newLedgerEntry, ...(financialConfig.ledger || [])]
    });
    toast.success('Gasto actualizado correctamente');
  }, [financialConfig, accounts, persistConfig]);

  const deleteExpense = useCallback(async (expenseId) => {
    if (!financialConfig || !expenseId) return;
    const currentExpenses = financialConfig.expenses || [];
    const existingExpense = currentExpenses.find(e => e.id === expenseId);
    if (!existingExpense) {
      toast.error('No se encontró el gasto a eliminar');
      return;
    }

    const expAmount = Number(existingExpense.amount || 0);
    const expAccountId = existingExpense.accountId;
    const targetAccount = accounts.find(a => a.id === expAccountId) || accounts.find(a => a.name === existingExpense.accountName);

    const updatedAccounts = accounts.map(a => {
      if (targetAccount && a.id === targetAccount.id) {
        return { ...a, balance: Number(a.balance || 0) + expAmount };
      }
      return a;
    });

    const updatedExpenses = currentExpenses.filter(e => e.id !== expenseId);

    const newLedgerEntry = {
      id: `leg_del_${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'credit',
      amount: expAmount,
      accountId: targetAccount?.id || 'unknown',
      accountName: targetAccount?.name || existingExpense.accountName || 'Cuenta',
      category: 'Anulación de Gasto',
      concept: `Anulación de gasto: ${existingExpense.description} (+ $${expAmount.toLocaleString('es-CO')})`,
      balanceAfter: updatedAccounts.find(a => a.id === targetAccount?.id)?.balance || 0
    };

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      expenses: updatedExpenses,
      ledger: [newLedgerEntry, ...(financialConfig.ledger || [])]
    });
    toast.success('Gasto eliminado y saldo reembolsado a la cuenta');
  }, [financialConfig, accounts, persistConfig]);

  const transferBetweenAccounts = useCallback(async ({
    fromAccountId,
    toAccountId,
    amount,
    notes = ''
  }) => {
    if (!financialConfig) return;
    const transferAmount = Number(amount || 0);
    if (transferAmount <= 0) {
      toast.error('El monto a transferir debe ser mayor a 0');
      return;
    }
    if (fromAccountId === toAccountId) {
      toast.error('La cuenta origen y destino deben ser distintas');
      return;
    }

    const fromAcc = accounts.find(a => a.id === fromAccountId);
    const toAcc = accounts.find(a => a.id === toAccountId);
    if (!fromAcc || !toAcc) {
      toast.error('Cuenta no encontrada');
      return;
    }

    const updatedAccounts = accounts.map(a => {
      if (a.id === fromAccountId) return { ...a, balance: Math.max(0, Number(a.balance || 0) - transferAmount) };
      if (a.id === toAccountId) return { ...a, balance: Number(a.balance || 0) + transferAmount };
      return a;
    });

    const now = new Date().toISOString();
    const ledgerOut = {
      id: `leg_xfer_out_${Date.now()}`,
      timestamp: now,
      type: 'debit',
      amount: transferAmount,
      accountId: fromAcc.id,
      accountName: fromAcc.name,
      category: 'Transferencia entre Cuentas',
      concept: `Salida hacia ${toAcc.name} ${notes ? `(${notes})` : ''}`,
      balanceAfter: Math.max(0, Number(fromAcc.balance || 0) - transferAmount)
    };

    const ledgerIn = {
      id: `leg_xfer_in_${Date.now()}`,
      timestamp: now,
      type: 'credit',
      amount: transferAmount,
      accountId: toAcc.id,
      accountName: toAcc.name,
      category: 'Transferencia entre Cuentas',
      concept: `Entrada desde ${fromAcc.name} ${notes ? `(${notes})` : ''}`,
      balanceAfter: Number(toAcc.balance || 0) + transferAmount
    };

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      ledger: [ledgerIn, ledgerOut, ...(financialConfig.ledger || [])]
    });
    toast.success(`Transferidos $${transferAmount.toLocaleString('es-CO')} de ${fromAcc.name} a ${toAcc.name}`);
  }, [financialConfig, accounts, persistConfig]);

  const settleReceivable = useCallback(async ({
    receivableId,
    amountToPay,
    accountId,
    notes = '',
    isHistorical = false,
    groupItems = null,
    customerName = ''
  }) => {
    if (!financialConfig) return;
    const targetAccount = accounts.find(a => a.id === accountId) || accounts[0];

    // ─── MODO AGRUPADO POR CLIENTE (FIFO: del pedido más antiguo al más reciente) ───
    if (Array.isArray(groupItems) && groupItems.length > 0) {
      const sortedItems = [...groupItems].sort(
        (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
      );
      const totalGroupDue = sortedItems.reduce((s, r) => s + Number(r.balanceDue || 0), 0);
      const requestedPay = Number(amountToPay || totalGroupDue);
      if (requestedPay <= 0) return;

      let remaining = requestedPay;
      let totalApplied = 0;
      let appliedCount = 0;
      let updatedCustomRecs = financialConfig?.custom_receivables || [];

      for (const item of sortedItems) {
        if (remaining <= 0) break;
        const itemDue = Number(item.balanceDue || 0);
        if (itemDue <= 0) continue;

        const slice = Math.min(remaining, itemDue);
        remaining -= slice;
        totalApplied += slice;
        appliedCount += 1;

        if (item.orderId) {
          const newPaid = Number(item.paidAmount || 0) + slice;
          const isFullyPaid = newPaid >= Number(item.totalAmount || 0);
          await supabase
            .from('orders')
            .update({
              paid_amount: newPaid,
              payment_status: isFullyPaid ? 'paid' : 'pending',
              payment_method: isHistorical ? `${targetAccount.name} (Ajuste Histórico)` : targetAccount.name,
              updated_at: new Date().toISOString()
            })
            .eq('id', item.orderId);
        }

        if (item.type === 'opening_receivable') {
          updatedCustomRecs = updatedCustomRecs.map(cr => {
            if (cr.id === item.id) {
              const newBal = Math.max(0, Number(cr.balanceDue) - slice);
              return {
                ...cr,
                paidAmount: Number(cr.paidAmount || 0) + slice,
                balanceDue: newBal,
                status: newBal === 0 ? 'paid' : 'partial'
              };
            }
            return cr;
          });
        }
      }

      if (totalApplied <= 0) return;

      let updatedAccounts = accounts;
      let newLedgerEntries = financialConfig?.ledger || [];
      const displayClient = customerName || sortedItems[0]?.customerName || 'Cliente';

      if (!isHistorical) {
        const newBalance = Number(targetAccount.balance || 0) + totalApplied;
        updatedAccounts = accounts.map(a => (a.id === targetAccount.id ? { ...a, balance: newBalance } : a));
        newLedgerEntries = [{
          id: `leg_rec_grp_${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'credit',
          amount: totalApplied,
          accountId: targetAccount.id,
          accountName: targetAccount.name,
          category: 'Cobro de Cartera',
          concept: `Recaudo fiado de ${displayClient} (${appliedCount} pedido${appliedCount === 1 ? '' : 's'} FIFO) ${notes ? `(${notes})` : ''}`.trim(),
          balanceAfter: newBalance
        }, ...newLedgerEntries];
      }

      await persistConfig({
        ...financialConfig,
        accounts: updatedAccounts,
        custom_receivables: updatedCustomRecs,
        ledger: newLedgerEntries
      });
      await fetchFinancialOrders();
      toast.success(
        `Abono de $${totalApplied.toLocaleString('es-CO')} aplicado a ${appliedCount} pedido${appliedCount === 1 ? '' : 's'} de ${displayClient}`
      );
      return;
    }

    // ─── MODO INDIVIDUAL ───
    const targetReceivable = allReceivables.find(r => r.id === receivableId);
    if (!targetReceivable) {
      toast.error('Fiado / Cartera no encontrado');
      return;
    }

    const payAmount = Number(amountToPay || targetReceivable.balanceDue);

    if (targetReceivable.orderId) {
      const newPaid = Number(targetReceivable.paidAmount || 0) + payAmount;
      const isFullyPaid = newPaid >= Number(targetReceivable.totalAmount);
      await supabase
        .from('orders')
        .update({
          paid_amount: newPaid,
          payment_status: isFullyPaid ? 'paid' : 'pending',
          payment_method: isHistorical ? `${targetAccount.name} (Ajuste Histórico)` : targetAccount.name,
          updated_at: new Date().toISOString()
        })
        .eq('id', targetReceivable.orderId);
    }

    let updatedCustomRecs = financialConfig?.custom_receivables || [];
    if (targetReceivable.type === 'opening_receivable') {
      updatedCustomRecs = updatedCustomRecs.map(cr => {
        if (cr.id === receivableId) {
          const newBal = Math.max(0, Number(cr.balanceDue) - payAmount);
          return {
            ...cr,
            paidAmount: Number(cr.paidAmount || 0) + payAmount,
            balanceDue: newBal,
            status: newBal === 0 ? 'paid' : 'partial'
          };
        }
        return cr;
      });
    }

    let updatedAccounts = accounts;
    let newLedgerEntries = financialConfig?.ledger || [];

    if (!isHistorical) {
      const newBalance = Number(targetAccount.balance || 0) + payAmount;
      updatedAccounts = accounts.map(a => (a.id === targetAccount.id ? { ...a, balance: newBalance } : a));
      newLedgerEntries = [{
        id: `leg_rec_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'credit',
        amount: payAmount,
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        category: 'Cobro de Cartera',
        concept: `Recaudo fiado de ${targetReceivable.customerName} ${notes ? `(${notes})` : ''}`,
        balanceAfter: newBalance
      }, ...newLedgerEntries];
    }

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      custom_receivables: updatedCustomRecs,
      ledger: newLedgerEntries
    });
    await fetchFinancialOrders();
    toast.success(`Cobro de $${payAmount.toLocaleString('es-CO')} registrado con éxito`);
  }, [financialConfig, allReceivables, accounts, persistConfig, fetchFinancialOrders]);

  const discardReceivable = useCallback(async (receivableId) => {
    if (!receivableId || !financialConfig) return;
    try {
      const updatedDiscarded = Array.from(new Set([...(financialConfig.discarded_order_ids || []), receivableId]));
      const { error } = await supabase
        .from('orders')
        .update({
          status: 'cancelled',
          cancellation_reason: 'Pedido de prueba descartado',
          payment_status: 'cancelled',
          updated_at: new Date().toISOString()
        })
        .eq('id', receivableId)
        .eq('brand_id', brandId)
        .select('id')
        .single();
      if (error) throw error;

      await persistConfig({ ...financialConfig, discarded_order_ids: updatedDiscarded });
      await fetchFinancialOrders();
      toast.success('Pedido de prueba descartado de la cartera');
    } catch (err) {
      toast.error('Error al descartar prueba: ' + err.message);
    }
  }, [brandId, financialConfig, persistConfig, fetchFinancialOrders]);

  const restoreReceivable = useCallback(async (receivableId) => {
    if (!receivableId || !financialConfig) return;
    try {
      const updatedDiscarded = (financialConfig.discarded_order_ids || []).filter(id => id !== receivableId);
      supabase
        .from('orders')
        .update({
          status: 'delivered',
          payment_status: 'pending',
          updated_at: new Date().toISOString()
        })
        .eq('id', receivableId)
        .then(() => fetchFinancialOrders());

      await persistConfig({ ...financialConfig, discarded_order_ids: updatedDiscarded });
      toast.success('Pedido restaurado a la cartera activa');
    } catch (err) {
      toast.error('Error al restaurar: ' + err.message);
    }
  }, [financialConfig, persistConfig, fetchFinancialOrders]);

  const createAccount = useCallback(async ({ name, type = 'digital_wallet', initialBalance = 0 }) => {
    if (!financialConfig || !name) return;
    const cleanName = name.trim();
    const newId = `acc_${Date.now()}`;
    const initBal = Number(initialBalance || 0);
    const newAcc = {
      id: newId,
      name: cleanName,
      type,
      balance: initBal,
      initial_balance: initBal,
      is_default: false,
      manually_added: true
    };

    let newLedger = financialConfig?.ledger || [];
    if (initBal > 0) {
      newLedger = [{
        id: `leg_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'credit',
        amount: initBal,
        accountId: newId,
        accountName: cleanName,
        category: 'Apertura de Cuenta',
        concept: `Saldo inicial creado para ${cleanName}`,
        balanceAfter: initBal
      }, ...newLedger];
    }

    await persistConfig({
      ...financialConfig,
      accounts: [...accounts, newAcc],
      ledger: newLedger
    });

    toast.success(`Bolsillo "${cleanName}" creado`);
  }, [financialConfig, accounts, persistConfig]);

  const editAccount = useCallback(async ({ id, name, type }) => {
    if (!financialConfig || !id) return;
    const cleanName = (name || '').trim();

    const updatedAccounts = accounts.map(a =>
      a.id === id ? { ...a, name: cleanName, type, manually_added: true } : a
    );
    await persistConfig({ ...financialConfig, accounts: updatedAccounts });

    toast.success(`Bolsillo "${cleanName}" actualizado`);
  }, [financialConfig, accounts, persistConfig]);

  const deleteAccount = useCallback(async (accountId) => {
    if (!financialConfig || !accountId) return;
    const target = accounts.find(a => a.id === accountId);
    if (!target) return;
    if (accounts.length <= 1) {
      toast.error('Debes mantener al menos una cuenta activa');
      return;
    }
    await persistConfig({
      ...financialConfig,
      accounts: accounts.filter(a => a.id !== accountId)
    });

    toast.success(`Bolsillo "${target.name}" eliminado`);
  }, [financialConfig, accounts, persistConfig]);

  const applyCashCountAdjustment = useCallback(async ({
    accountId,
    countedTotal,
    currentBalance,
    note = ''
  }) => {
    if (!financialConfig) return;
    const targetAccount = accounts.find(a => a.id === accountId) || accounts[0];
    if (!targetAccount) return;

    const counted = Math.max(0, Math.round(Number(countedTotal || 0)));
    const expected = Math.round(Number(currentBalance ?? targetAccount.balance ?? 0));
    const diff = counted - expected;

    if (diff === 0) {
      toast.success(`¡Caja cuadrada al peso en ${targetAccount.name}! ($ ${counted.toLocaleString('es-CO')})`);
      return;
    }

    const now = new Date().toISOString();
    const cleanNote = String(note || '').trim();
    const noteSuffix = cleanNote ? ` · ${cleanNote}` : '';
    const absDiff = Math.abs(diff);

    const updatedAccounts = accounts.map(a =>
      a.id === targetAccount.id ? { ...a, balance: counted } : a
    );

    let updatedExpenses = financialConfig.expenses || [];
    let newLedgerEntry;

    if (diff > 0) {
      // Sobrante de caja -> Ingreso extra en Libro Mayor (useFinance.js suma 'Arqueo de Caja (Sobrante)')
      newLedgerEntry = {
        id: `leg_cash_surplus_${Date.now()}`,
        timestamp: now,
        type: 'credit',
        amount: absDiff,
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        category: 'Arqueo de Caja (Sobrante)',
        concept: `Sobrante en arqueo (${targetAccount.name}: sistema $${expected.toLocaleString('es-CO')} → contado $${counted.toLocaleString('es-CO')})${noteSuffix}`,
        balanceAfter: counted
      };
    } else {
      // Faltante / fuga de caja -> Entra a Gastos (useFinance.js descuenta el gasto del bolsillo, sin doble descuento) + rastro en Libro Mayor
      const shortageExpense = {
        id: `exp_cash_short_${Date.now()}`,
        category: 'Faltante / Fuga de Caja',
        amount: absDiff,
        description: `Faltante en arqueo de efectivo (sistema $${expected.toLocaleString('es-CO')} → contado $${counted.toLocaleString('es-CO')})${noteSuffix}`,
        beneficiary: 'Arqueo de Caja',
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        date: now,
        isCashCountAdjustment: true
      };
      updatedExpenses = [shortageExpense, ...updatedExpenses];

      newLedgerEntry = {
        id: `leg_cash_short_${Date.now()}`,
        timestamp: now,
        type: 'debit',
        amount: absDiff,
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        category: 'Arqueo de Caja (Faltante)',
        concept: `Faltante / fuga en arqueo (${targetAccount.name}: sistema $${expected.toLocaleString('es-CO')} → contado $${counted.toLocaleString('es-CO')})${noteSuffix}`,
        balanceAfter: counted
      };
    }

    await persistConfig({
      ...financialConfig,
      accounts: updatedAccounts,
      expenses: updatedExpenses,
      ledger: [newLedgerEntry, ...(financialConfig.ledger || [])]
    });

    if (diff > 0) {
      toast.success(
        `Arqueo aplicado: sobrante de +$${absDiff.toLocaleString('es-CO')} registrado en el Historial. ${targetAccount.name} quedó en $${counted.toLocaleString('es-CO')}.`
      );
    } else {
      toast.success(
        `Arqueo aplicado: faltante de -$${absDiff.toLocaleString('es-CO')} registrado en Gastos y en el Historial. ${targetAccount.name} quedó en $${counted.toLocaleString('es-CO')}.`
      );
    }
  }, [financialConfig, accounts, persistConfig]);

  return {
    setInitialBalance,
    recordExpense,
    updateExpense,
    deleteExpense,
    transferBetweenAccounts,
    settleReceivable,
    discardReceivable,
    restoreReceivable,
    createAccount,
    editAccount,
    deleteAccount,
    applyCashCountAdjustment
  };
}
