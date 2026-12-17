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

import {DatePickerComponent} from "./date-picker.component";
import {ComponentFixture, fakeAsync, TestBed, tick} from "@angular/core/testing";
import {AbstractControl, FormsModule, ReactiveFormsModule, UntypedFormControl, UntypedFormGroup} from "@angular/forms";
import {NgbDateAdapter, NgbDateParserFormatter, NgbDatepickerModule} from "@ng-bootstrap/ng-bootstrap";
import {CustomDateAdapter, CustomDateParserFormatter} from "../../../util/date-adapter/ngb-date-adapter";
import {ChangeDetectionStrategy, Component, DebugElement} from "@angular/core";
import {By} from "@angular/platform-browser";
import {expect, vi} from 'vitest';

describe('DatePickerComponent', () => {
    let component: DatePickerComponent;
    let fixture: ComponentFixture<DatePickerComponent>;
    let control: AbstractControl;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            declarations: [DatePickerComponent],
            imports: [FormsModule, ReactiveFormsModule, NgbDatepickerModule]
        }).compileComponents();

        fixture = TestBed.createComponent(DatePickerComponent);
        component = fixture.componentInstance;
        control = new UntypedFormControl('');
        component.control = control;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should initialize with correct date values and min/max dates', () => {
        component.ngOnInit();
        expect(component.date).toBe('');
        expect(component.today).toBeDefined();

        if (component.allowFuture) {
            expect(component.maxDate).toBeNull();
        }
        else {
            expect(component.maxDate).toEqual({
                year: component.today.getFullYear(),
                month: component.today.getMonth() + 1,
                day: component.today.getDate()
            });
        }

        if (component.allowPast) {
            expect(component.minDate).toEqual({
                year: component.today.getFullYear() - 100,
                month: 1,
                day: 1
            });
        }
        else {
            expect(component.minDate).toEqual({
                year: component.today.getFullYear(),
                month: component.today.getMonth() + 1,
                day: component.today.getDate()
            });
        }
    });

    it('should update control value if date is valid', () => {
        component.date = '2024-07-01';
        component.update();
        expect(component.error).toBeNull();
        expect(control.value).toBe('2024-07-01');
    });

    it('should set error if date is invalid', () => {
        component.date = '2024-13-01';
        component.update();
        expect(component.error).toBe('Incorrect date format, please type date in yyyy-mm-dd');
        expect(control.value).toBe('');
    });

    it('should set error if date format is invalid', () => {
        component.date = '01-2024-07';
        component.update();
        expect(component.error).toBe('Incorrect date format, please type date in yyyy-mm-dd');
        expect(control.value).toBe('');
    });

    it('should clear the date and control value', () => {
        component.date = '2024-07-01';
        control.patchValue(component.date);
        component.clear();
        expect(component.date).toBeNull();
        expect(control.value).toBeNull();
    });

    it('should display error message if error is present', () => {
        component.error = 'Test error message';
        fixture.detectChanges();
        const errorMessage: DebugElement = fixture.debugElement.query(By.css('.alert-danger'));
        expect(errorMessage.nativeElement.textContent).toContain('Test error message');
    });

    it('should call update method when date changes', () => {
        vi.spyOn(component, 'update').mockReturnValue(undefined);
        const input: DebugElement = fixture.debugElement.query(By.css('input[name="dp"]'));
        input.nativeElement.value = '2024-07-01';
        input.triggerEventHandler('ngModelChange', '2024-07-01');
        fixture.detectChanges();
        expect(component.update).toHaveBeenCalled();
    });

    it('should call clear method when Clear button is clicked', () => {
        vi.spyOn(component, 'clear').mockReturnValue(undefined);
        const clearButton: DebugElement = fixture.debugElement.query(By.css('.btn-danger'));
        clearButton.nativeElement.click();
        expect(component.clear).toHaveBeenCalled();
    });

});

@Component({
    template: `
      <form [formGroup]="form">
        <app-date-picker [control]="form.controls.date"></app-date-picker>
      </form>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class DatePickerHostComponent {
    form = new UntypedFormGroup({date: new UntypedFormControl('2020-01-01')});
}

describe('DatePickerComponent in a parent reactive form', () => {
    let fixture: ComponentFixture<DatePickerHostComponent>;
    let host: DatePickerHostComponent;
    let input: HTMLInputElement;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            declarations: [DatePickerHostComponent, DatePickerComponent],
            imports: [FormsModule, ReactiveFormsModule, NgbDatepickerModule],
            providers: [
                {provide: NgbDateAdapter, useClass: CustomDateAdapter},
                {provide: NgbDateParserFormatter, useClass: CustomDateParserFormatter}
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(DatePickerHostComponent);
        host = fixture.componentInstance;
    });

    function render() {
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
        input = fixture.debugElement.query(By.css('input[name="dp"]')).nativeElement;
    }

    it('should show the parent control value in the input', fakeAsync(() => {
        render();
        expect(input.value).toBe('2020-01-01');
    }));

    it('should pass a typed valid date to the parent form without marking it dirty', fakeAsync(() => {
        render();
        input.value = '2024-07-01';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(host.form.value).toEqual({date: '2024-07-01'});
        expect(host.form.pristine).toBe(true);
    }));

    it('should pass a date picked from the calendar to the parent form and mark it dirty', fakeAsync(() => {
        render();
        fixture.debugElement.query(By.css('.btn-primary')).nativeElement.click();
        fixture.detectChanges();
        tick();

        const day = Array.from(document.querySelectorAll<HTMLElement>('.ngb-dp-day:not(.hidden)'))
            .find(el => el.textContent.trim() === '15');
        day.click();
        fixture.detectChanges();
        tick();

        expect(host.form.value).toEqual({date: '2020-01-15'});
        expect(host.form.dirty).toBe(true);
    }));
});
