
import { StateCreator } from 'zustand';
import { StoreState, AuthSlice } from '../storeTypes';
import { db } from '../../db';
import { CloudSyncService } from '../../services/CloudSyncService';

export const createAuthSlice: StateCreator<StoreState, [], [], AuthSlice> = (set, get) => ({
    currentUser: null,
    users: [],
    roles: [],

    setCurrentUser: (user) => {
        const prevUser = get().currentUser;
        if (user && !prevUser) {
            get().logAudit(
                'Inicio de Sesión',
                `El usuario ${user.username} ha ingresado al sistema.`,
                'LOGIN'
            );
        } else if (!user && prevUser) {
            get().logAudit(
                'Cierre de Sesión',
                `El usuario ${prevUser.username} ha salido del sistema.`,
                'LOGOUT'
            );
        }
        set({ currentUser: user });
    },

    addUser: async (user) => {
        const id = await db.users.add(user);
        get().logAudit(
            'Usuario Creado',
            `Se creó el usuario ${user.username} (${user.roleName})`,
            'CREATE'
        );
        set(state => ({ users: [...state.users, { ...user, id: Number(id) }] }));
        
        // Sync
        await CloudSyncService.addToQueue('USER_UPDATE', user);
        get().startCloudSync();
    },
    updateUser: async (user) => {
        await db.users.update(user.id, user);
        get().logAudit(
            'Usuario Modificado',
            `Se actualizaron datos del usuario ${user.username}`,
            'UPDATE'
        );
        set(state => ({ users: state.users.map(u => u.id === user.id ? user : u) }));
        
        // Sync
        await CloudSyncService.addToQueue('USER_UPDATE', user);
        get().startCloudSync();
    },
    deleteUser: async (id) => {
        const user = get().users.find(u => u.id === id);
        await db.users.delete(id);
        get().logAudit(
            'Usuario Eliminado',
            `Se eliminó el usuario ${user?.username || id}`,
            'DELETE'
        );
        set(state => ({ users: state.users.filter(u => u.id !== id) }));
        
        // Sync (Sending ID with deleted flag structure if needed, or just object)
        if (user) {
            await CloudSyncService.addToQueue('USER_UPDATE', { ...user, active: false }); // Soft delete simulation for sync
            get().startCloudSync();
        }
    },
    addRole: async (role) => {
        const id = await db.roles.add(role);
        get().logAudit(
            'Rol Creado',
            `Se creó el rol ${role.name}`,
            'CREATE'
        );
        set(state => ({ roles: [...state.roles, { ...role, id: Number(id) }] }));
        
        // Sync
        await CloudSyncService.addToQueue('ROLE_UPDATE', role);
        get().startCloudSync();
    },
    updateRole: async (role) => {
        await db.roles.update(role.id, role);
        get().logAudit(
            'Rol Modificado',
            `Se actualizaron permisos del rol ${role.name}`,
            'UPDATE'
        );
        set(state => ({ roles: state.roles.map(r => r.id === role.id ? role : r) }));
        
        // Sync
        await CloudSyncService.addToQueue('ROLE_UPDATE', role);
        get().startCloudSync();
    },
    deleteRole: async (id) => {
        const role = get().roles.find(r => r.id === id);
        await db.roles.delete(id);
        get().logAudit(
            'Rol Eliminado',
            `Se eliminó el rol ${role?.name || id}`,
            'DELETE'
        );
        set(state => ({ roles: state.roles.filter(r => r.id !== id) }));
        
        // Sync
        if (role) {
            await CloudSyncService.addToQueue('ROLE_UPDATE', { ...role, _deleted: true }); 
            get().startCloudSync();
        }
    },
    checkPermission: (permission) => {
        const { currentUser, roles } = get();
        if (!currentUser) return false;
        const role = roles.find(r => r.id === currentUser.roleId);
        if (!role) return false;
        // Robust check: Ensure permissions is an array before using includes
        return role.isSystem || (Array.isArray(role.permissions) && role.permissions.includes(permission));
    },
});
