
import { create } from 'zustand';
import { StoreState } from './store/storeTypes';
import { createAuthSlice } from './store/slices/authSlice';
import { createInventorySlice } from './store/slices/inventorySlice';
import { createPosSlice } from './store/slices/posSlice';
import { createCrmSlice } from './store/slices/crmSlice';
import { createFinanceSlice } from './store/slices/financeSlice';
import { createSystemSlice } from './store/slices/systemSlice';

export const useStore = create<StoreState>((...a) => ({
  ...createAuthSlice(...a),
  ...createInventorySlice(...a),
  ...createPosSlice(...a),
  ...createCrmSlice(...a),
  ...createFinanceSlice(...a),
  ...createSystemSlice(...a),
}));
