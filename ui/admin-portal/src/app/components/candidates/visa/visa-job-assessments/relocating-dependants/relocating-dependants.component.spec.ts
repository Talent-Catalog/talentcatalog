/*
 * Copyright (c) 2026 Talent Catalog.
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/.
 */

import type {MockedObject} from "vitest";
import {ComponentFixture, fakeAsync, TestBed, tick} from '@angular/core/testing';
import {ReactiveFormsModule, UntypedFormBuilder} from '@angular/forms';
import {RelocatingDependantsComponent} from './relocating-dependants.component';
import {CandidateVisaCheckService} from '../../../../../services/candidate-visa-check.service';
import {By} from '@angular/platform-browser';
import {NgSelectModule} from '@ng-select/ng-select';
import {CUSTOM_ELEMENTS_SCHEMA, DebugElement} from '@angular/core';
import {CandidateDependant, DependantRelations} from "../../../../../model/candidate";
import {AutosaveStatusComponent} from "../../../../util/autosave-status/autosave-status.component";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {provideHttpClient, withInterceptorsFromDi, withXhr} from "@angular/common/http";
import {of, Subject, throwError} from "rxjs";
import {mockCandidateOpportunity} from "../../../../../MockData/MockCandidateOpportunity";
import {CandidateOpportunityService} from "../../../../../services/candidate-opportunity.service";
import {CandidateDependantService} from "../../../../../services/candidate-dependant.service";
import {CandidateOpportunity} from "../../../../../model/candidate-opportunity";
import {MockCandidate} from "../../../../../MockData/MockCandidate";
import {AuthorizationService} from "../../../../../services/authorization.service";
import {expect, vi} from 'vitest';

describe('RelocatingDependantsComponent', () => {
    let component: RelocatingDependantsComponent;
    let fixture: ComponentFixture<RelocatingDependantsComponent>;
    let candidateVisaCheckService: MockedObject<CandidateVisaCheckService>;
    let candidateOpportunityService: MockedObject<CandidateOpportunityService>;
    let candidateDependantService: MockedObject<CandidateDependantService>;
    let authorizationService: MockedObject<AuthorizationService>;
    let fb: UntypedFormBuilder;

    const mockCandidate = new MockCandidate();
    const mockOpp: CandidateOpportunity = mockCandidateOpportunity;
    const mockDependants: CandidateDependant[] = [
        { id: 1, relation: DependantRelations.Partner, name: 'John Doe' },
        { id: 2, relation: DependantRelations.Child, name: 'Jane Doe' }
    ];

    beforeEach(async () => {
        const candidateVisaCheckServiceSpy = {
            someMethod: vi.fn().mockName("CandidateVisaCheckService.someMethod")
        };
        const candidateOpportunityServiceSpy = {
            updateRelocatingDependants: vi.fn().mockReturnValue(of(undefined)),
            updateSfCaseRelocationInfo: vi.fn().mockName("CandidateOpportunityService.updateSfCaseRelocationInfo")
        };
        const candidateDependantServiceSpy = {
            list: vi.fn().mockName("CandidateDependantService.list")
        };
        const authorizationServiceSpy = {
            isReadOnly: vi.fn().mockName("AuthorizationService.isReadOnly")
        };

        await TestBed.configureTestingModule({
            declarations: [RelocatingDependantsComponent, AutosaveStatusComponent],
            imports: [ReactiveFormsModule, NgSelectModule],
            providers: [
                { provide: UntypedFormBuilder },
                { provide: CandidateVisaCheckService, useValue: candidateVisaCheckServiceSpy },
                { provide: CandidateOpportunityService, useValue: candidateOpportunityServiceSpy },
                { provide: CandidateDependantService, useValue: candidateDependantServiceSpy },
                { provide: AuthorizationService, useValue: authorizationServiceSpy },
                provideHttpClient(withXhr(), withInterceptorsFromDi()),
                provideHttpClientTesting()
            ],
            schemas: [CUSTOM_ELEMENTS_SCHEMA]
        }).compileComponents();

        candidateVisaCheckService = TestBed.inject(CandidateVisaCheckService) as MockedObject<CandidateVisaCheckService>;
        candidateOpportunityService = TestBed.inject(CandidateOpportunityService) as MockedObject<CandidateOpportunityService>;
        candidateDependantService = TestBed.inject(CandidateDependantService) as MockedObject<CandidateDependantService>;
        authorizationService = TestBed.inject(AuthorizationService) as MockedObject<AuthorizationService>;
        fb = TestBed.inject(UntypedFormBuilder);
    });

    beforeEach(() => {
        fixture = TestBed.createComponent(RelocatingDependantsComponent);
        component = fixture.componentInstance;
        candidateDependantService.list.mockReturnValue(of(mockDependants));
        authorizationService.isReadOnly.mockReturnValue(false);
        showCase(mockCandidate.id, 10, [1]);
    });

    function showCase(candidateId: number, id: number, relocatingDependantIds: number[]) {
        fixture.componentRef.setInput('candidateId', candidateId);
        fixture.componentRef.setInput('candidateOpp', {...mockOpp, id, relocatingDependantIds});
        fixture.detectChanges();
        return component.candidateOpp;
    }

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should fetch dependants on init', () => {
        expect(candidateDependantService.list).toHaveBeenCalledExactlyOnceWith(component.candidateId);
        expect(component.dependants).toEqual(mockDependants);
        expect(component.loading).toBe(false);
    });

    it('clears the old options and selection without saving when switching to an empty case', fakeAsync(() => {
        expect(fixture.nativeElement.querySelector('ng-select').textContent).toContain('John Doe');
        candidateDependantService.list.mockReturnValue(of([]));
        showCase(200, 20, []);
        tick(1000);

        expect(candidateDependantService.list).toHaveBeenLastCalledWith(200);
        expect(component.dependants).toEqual([]);
        expect(component.form.value.relocatingDependantIds).toEqual([]);
        expect(fixture.nativeElement.querySelector('ng-select').textContent).not.toContain('John Doe');
        expect(candidateOpportunityService.updateRelocatingDependants).not.toHaveBeenCalled();
    }));

    it('ignores late results from a previous candidate', () => {
        const pending = new Subject<CandidateDependant[]>();
        const previousStats = new Subject<void>();
        candidateOpportunityService.updateSfCaseRelocationInfo.mockReturnValue(previousStats);
        const current = [{id: 3, name: 'Sam'}];
        candidateDependantService.list.mockReturnValueOnce(pending).mockReturnValueOnce(of(current));
        showCase(200, 20, []);
        component.requestSfCaseRelocationInfoUpdate();
        expect(component.dependants).toEqual([]);
        showCase(300, 30, [3]);
        expect(pending.observed).toBe(false);
        expect(previousStats.observed).toBe(true);
        pending.next(mockDependants);
        previousStats.error('Previous case stats failed');
        fixture.detectChanges();

        expect(component.error).toBeNull();
        expect(component.updatingSf).toBe(false);
        expect(component.dependants).toEqual(current);
        expect(fixture.nativeElement.querySelector('ng-select').textContent).toContain('Sam');
    });

    it('debounces edits and saves only to their original case after switching', fakeAsync(() => {
        const first = component.candidateOpp;
        const save = candidateOpportunityService.updateRelocatingDependants;
        component.form.patchValue({relocatingDependantIds: [2]});
        tick(500);
        component.form.patchValue({relocatingDependantIds: [1, 2]});
        const second = showCase(200, 20, []);
        tick(999);
        expect(save).not.toHaveBeenCalled();
        tick(1);

        expect(save).toHaveBeenCalledExactlyOnceWith(10, {id: 10, relocatingDependantIds: [1, 2]});
        expect(first.relocatingDependantIds).toEqual([1, 2]);
        expect(second.relocatingDependantIds).toEqual([]);
    }));

    it('keeps rapid edits to two cases of the same candidate separate', fakeAsync(() => {
        const save = candidateOpportunityService.updateRelocatingDependants;
        save.mockReturnValueOnce(throwError(() => new Error('Previous case failed')));
        component.form.patchValue({relocatingDependantIds: [2]});
        const second = showCase(mockCandidate.id, 20, []);
        expect(component.form.value.relocatingDependantIds).toEqual([]);
        component.form.patchValue({relocatingDependantIds: [1]});
        tick(1000);

        expect(save).toHaveBeenCalledTimes(2);
        expect(save).toHaveBeenNthCalledWith(1, 10, {id: 10, relocatingDependantIds: [2]});
        expect(save).toHaveBeenNthCalledWith(2, 20, {id: 20, relocatingDependantIds: [1]});
        expect(second.relocatingDependantIds).toEqual([1]);
        expect(component.error).toBeNull();
    }));

    it('keeps in-flight saves independent when editing a second case and returning', fakeAsync(() => {
        const firstSave = new Subject<void>();
        const secondSave = new Subject<void>();
        const save = candidateOpportunityService.updateRelocatingDependants;
        save.mockReturnValueOnce(firstSave).mockReturnValueOnce(secondSave);
        component.form.patchValue({relocatingDependantIds: [2]});
        tick(1000);

        const second = showCase(200, 20, []);
        component.form.patchValue({relocatingDependantIds: [1, 2]});
        tick(1000);
        const first = showCase(mockCandidate.id, 10, [1]);
        expect(firstSave.observed).toBe(true);
        expect(component.form.value.relocatingDependantIds).toEqual([2]);
        secondSave.next();
        secondSave.complete();
        expect(second.relocatingDependantIds).toEqual([1, 2]);
        expect(first.relocatingDependantIds).toEqual([1]);
        expect(component.saving).toBe(true);
        firstSave.next();
        firstSave.complete();
        expect(first.relocatingDependantIds).toEqual([2]);
        expect(component.saving).toBe(false);
        expect(save).toHaveBeenCalledTimes(2);
    }));

    it('should initialize form with relocatingDependantIds control', () => {
        expect(component.form.contains('relocatingDependantIds')).toBe(true);
    });

    it('should render autosave status component', () => {
        const autosaveStatusComponent = fixture.debugElement.query(By.css('app-autosave-status'));
        expect(autosaveStatusComponent).toBeTruthy();
    });

    it('should display error message when error is set', () => {
        component.error = 'Some error message';
        fixture.detectChanges();
        const errorElement: HTMLElement = fixture.nativeElement.querySelector('div');
        expect(errorElement.textContent).toContain('Some error message');
    });

    it('should render ng-select with correct placeholder', () => {
        const ngSelect: DebugElement = fixture.debugElement.query(By.css('ng-select'));
        expect(ngSelect).toBeTruthy();
        expect(ngSelect.attributes['placeholder']).toBe('Select or type...');
    });

    it('should display the correct helper text', () => {
        const helperText: HTMLElement = fixture.nativeElement.querySelector('tc-description');
        expect(helperText.textContent).toContain("If a dependant isn't listed in the dropdown, you may need to add the dependant to the Dependants section under the Full Intake tab.");
    });

    it('should handle error when updating case stats', () => {
        candidateOpportunityService.updateSfCaseRelocationInfo.mockReturnValue(throwError('Error updating case stats'));

        component.requestSfCaseRelocationInfoUpdate();

        expect(candidateOpportunityService.updateSfCaseRelocationInfo).toHaveBeenCalledWith(component.candidateOpp.id);
        expect(component.error).toBe('Error updating case stats');
        expect(component.loading).toBe(false);
    });

    it('keeps a pending stats update with its own case when returning to it', () => {
        const pending = new Subject<void>();
        const update = candidateOpportunityService.updateSfCaseRelocationInfo;
        update.mockReturnValue(pending);
        component.requestSfCaseRelocationInfoUpdate();
        showCase(200, 20, []);
        expect(component.updatingSf).toBe(false);
        showCase(mockCandidate.id, 10, [1]);
        expect(component.updatingSf).toBe(true);
        component.requestSfCaseRelocationInfoUpdate();
        expect(update).toHaveBeenCalledExactlyOnceWith(10);
        pending.complete();
        expect(component.updatingSf).toBe(false);
    });
});
