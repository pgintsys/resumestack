import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
@Injectable({
  providedIn: 'root'
})
export class ResumeService {
private apiUrl = 'http://localhost:3000/api/resumes';
  constructor(private http: HttpClient) { }
  // Save Resume
  addResume(resumeData: any): Observable<any> {
    return this.http.post(this.apiUrl, resumeData);
  }

  // Search Resumes
  searchResumes(query: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/search?q=${query}`);
  }

  // Delete Resume
  deleteResume(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }

 exportFilteredExcel(search: string) {
  return this.http.post(
    `${this.apiUrl}/export-excel-filtered`,
    { search },
    { responseType: 'blob' }
  );
}

}
