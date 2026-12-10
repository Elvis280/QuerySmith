import { Routes } from '@angular/router';
import { LandingComponent } from './pages/landing/landing';
import { ChatComponent } from './pages/chat/chat';

export const routes: Routes = [
  { path: '', component: LandingComponent },
  { path: 'chat', component: ChatComponent },
  { path: '**', redirectTo: '' }
];
