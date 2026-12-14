import { Routes } from '@angular/router';
import { LandingComponent } from './pages/landing/landing';
import { ChatComponent } from './pages/chat/chat';
import { LoginComponent } from './pages/login/login';

export const routes: Routes = [
  { path: '', component: LandingComponent },
  { path: 'login', component: LoginComponent },
  { path: 'chat', component: ChatComponent },
  { path: '**', redirectTo: '' }
];
