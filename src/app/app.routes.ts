import { Routes } from '@angular/router';
import { CustomerChatComponent } from './pages/customer-chat/customer-chat.component';
import { ManagerComponent } from './pages/manager/manager.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'chat' },
  { path: 'chat', component: CustomerChatComponent },
  { path: 'manager', component: ManagerComponent },
  { path: '**', redirectTo: 'chat' },
];