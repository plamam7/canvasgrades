var li = document.createElement("li");
li.setAttribute("class", "menu-item ic-app-header__menu-list-item");
li.setAttribute("style", "display: block;");
li.innerHTML = `<a id="global_nav_history_link" class="ic-app-header__menu-list-link">
            <div class="menu-item-icon-container" aria-hidden="true" bis_skin_checked="1">
              <svg viewBox="0 0 1920 1920" class="ic-icon-svg menu-item__icon svg-icon-history" version="1.1" xmlns="http://www.w3.org/2000/svg">
    <path d="M960 112.941c-467.125 0-847.059 379.934-847.059 847.059 0 467.125 379.934 847.059 847.059 847.059 467.125 0 847.059-379.934 847.059-847.059 0-467.125-379.934-847.059-847.059-847.059M960 1920C430.645 1920 0 1489.355 0 960S430.645 0 960 0s960 430.645 960 960-430.645 960-960 960m417.905-575.955L903.552 988.28V395.34h112.941v536.47l429.177 321.77-67.765 90.465z" stroke="none" stroke-width="1" fill-rule="evenodd"></path>
</svg>
            </div>
            <div class="menu-item__text" bis_skin_checked="1">
              Grades
            </div>
          </a>`;
var getActualGrade = function getActualGrade() {
    function parseCanvasDate(input) {
        if (input === '') return;

        let year = new Date().getFullYear().toString();
        let [date, time] = input.includes('by')
            ? input.split(' by ')
            : input.split(' at ');
        if (date.includes(',')) {
            [date, year] = date.split(', ');
        }
        let [month, day] = date.split(' ');
        const period = time.match(/am|pm/)[0];
        let hour = time.replace(period, '');
        let minute = 0;
        if (hour.includes(':')) {
            [hour, minute] = hour.split(':');
        }

        return new Date(
            Number.parseInt(year),
            [
                'Jan',
                'Feb',
                'Mar',
                'Apr',
                'May',
                'Jun',
                'Jul',
                'Aug',
                'Sep',
                'Oct',
                'Nov',
                'Dec',
            ].indexOf(month),
            Number.parseInt(day),
            Number.parseInt(hour) +
            (period === 'pm' && Number.parseInt(hour) !== 12 ? 12 : 0),
            Number.parseInt(minute)
        ).getTime();
    }

    function toKebabCase(string) {
        return string
            .toLowerCase()
            .replaceAll(/\s+|_+/g, '-')
            .replaceAll(/[^\da-z-]+/g, '');
    }

    function getWeights() {
        const weights = {};

        const table =
            document.querySelector('[aria-label="Grading Period Weights"]') ||
            document.querySelector('[aria-label="Assignment Weights"]');

        // Scrape weights table for category/group names and percentages.
        for (const element of table.querySelectorAll('table tbody > tr')) {
            const group = element.querySelector('th').textContent;
            if (group === 'Total') continue;
            const weight =
                Number.parseFloat(element.querySelector('td').textContent.slice(0, 2)) /
                100;
            weights[group] = weight;
        }

        return weights;
    }

    function getAssignments() {
        const assignments = [];

        // Scrape assignments table for graded assignments.
        for (const assignment of document.querySelectorAll(
            '#grades_summary tr.assignment_graded.student_assignment'
        )) {
            let earned, available, title, group;

            const a = assignment.querySelector('th.title');
            title = a.querySelector('a').textContent;
            group = a.querySelector('div.context').textContent;

            const due = parseCanvasDate(
                assignment.querySelector('.due').textContent.trim()
            );
            const submitted = parseCanvasDate(
                assignment.querySelector('.submitted').textContent.trim()
            );

            const grades = assignment.querySelector('td.assignment_score span.grade');

            // Submitted but not yet graded
            if (grades.querySelector('.submission_icon')) continue;

            // Complete or incomplete
            if (grades.querySelector('.graded_icon')) {
                earned = Number.parseFloat(
                    assignment.querySelector('.original_points').textContent.trim()
                );
                available = earned;
            } else {
                const score = [...grades.childNodes]
                    .find(
                        (node) =>
                            node.nodeType === Node.TEXT_NODE && node.textContent.trim() !== ''
                    )
                    ?.textContent.trim();

                if (
                    score.includes('%') ||
                    !grades.nextElementSibling.textContent.includes('/')
                ) {
                    earned = Number.parseFloat(score.replace('%', ''));
                    available = 100;
                } else {
                    earned = Number.parseFloat(score);
                    if (typeof earned !== 'number' || Number.isNaN(earned)) continue;

                    available = Number.parseFloat(
                        grades.nextElementSibling.textContent.replace('/', '').trim()
                    );
                }
            }

            let countsTowardFinalGrade =
                assignment
                    .querySelector(
                        '[aria-label="This assignment does not count toward the final grade."]'
                    )
                    .getAttribute('style') === 'visibility: hidden;';

            const comments = [];
            const table =
                assignment.nextElementSibling.nextElementSibling.nextElementSibling.querySelector(
                    'td > table > tbody'
                );
            if (table) {
                for (const element of table.querySelectorAll('tr')) {
                    let [comment, details] = element.querySelectorAll('td');
                    let text = comment.querySelector('span').textContent;
                    let [name, ...date] = details.textContent.trim().split(',');
                    date = parseCanvasDate(date.join(',').trim());
                    comments.push({
                        text,
                        name: name.trim(),
                        date,
                    });
                }
            }

            assignments.push({
                earned,
                available,
                countsTowardFinalGrade,
                title,
                group,
                due,
                submitted,
                comments,
            });
        }

        return assignments;
    }

    function calculate() {
        const weights = getWeights();
        const assignments = getAssignments();

        if (assignments.length === 0) {
            console.warn('No graded assignments found!');
            return;
        }

        /* eslint-disable unicorn/prevent-abbreviations, unicorn/no-array-reduce */
        // Convert assignments array into an object of type { [category]: { totalEarned: number, totalAvailable: number }].
        const totalsPerGroup = assignments
            .filter((assignment) => assignment.countsTowardFinalGrade)
            .reduce((acc, { group, earned, available }) => {
                acc[group] = acc[group] || { totalEarned: 0, totalAvailable: 0 };
                acc[group].totalEarned += earned;
                acc[group].totalAvailable += available;
                return acc;
            }, {});
        /* eslint-enable */

        // Convert available out of total for each group into percentage values.
        const groupPercentages = {};
        for (const group in totalsPerGroup) {
            const { totalEarned, totalAvailable } = totalsPerGroup[group];
            groupPercentages[group] = (totalEarned / totalAvailable) * 100 || undefined;
        }

        let grade = 0;
        if (Object.entries(weights).length === 0) {
            // No weights, so we can just take total earned and available combined from all groups and get the percentage.
            console.log('Assignment groups / categories are not weighted.');
            let totalAvailable = 0;
            let totalEarned = 0;
            for (const group of Object.values(totalsPerGroup)) {
                totalEarned += group.totalEarned;
                totalAvailable += group.totalAvailable;
            }
            grade = (totalEarned / totalAvailable) * 100;
        } else {
            // Weights, so multiply each group's percentage by that group's weight and add to total, while keeping in mind that with some groups lacking assignments not all weights will be used (so use sum of weights given as denominator).
            let totalWeights = 0;
            for (const group in groupPercentages) {
                grade += groupPercentages[group] * weights[group];
                totalWeights += weights[group];
            }
            grade = grade / totalWeights;
        }

        return { grade: grade.toFixed(2), assignments };
    }

    const result = calculate();

    if (result) {
        console.log(result);
        (
            document.querySelector('#student-grades-final') ||
            document.querySelector('.student_assignment.final_grade')
        ).outerHTML = `<div class="student_assignment final_grade">Total: <span class="grade">${result.grade}%</span></div>`;
        localStorage.setItem(document.getElementById("breadcrumbs").innerHTML.split('href="')[4].split('\"')[0], result.grade);
        console.log("done")
        var oldAmount = Number(localStorage.getItem("gradesRecieved"));
        localStorage.setItem("gradesRecieved", oldAmount + 1);
        window.close()
    }
}
var getActualGrade1 = function getActualGrade1() {
    function parseCanvasDate(input) {
        if (input === '') return;

        let year = new Date().getFullYear().toString();
        let [date, time] = input.includes('by')
            ? input.split(' by ')
            : input.split(' at ');
        if (date.includes(',')) {
            [date, year] = date.split(', ');
        }
        let [month, day] = date.split(' ');
        const period = time.match(/am|pm/)[0];
        let hour = time.replace(period, '');
        let minute = 0;
        if (hour.includes(':')) {
            [hour, minute] = hour.split(':');
        }

        return new Date(
            Number.parseInt(year),
            [
                'Jan',
                'Feb',
                'Mar',
                'Apr',
                'May',
                'Jun',
                'Jul',
                'Aug',
                'Sep',
                'Oct',
                'Nov',
                'Dec',
            ].indexOf(month),
            Number.parseInt(day),
            Number.parseInt(hour) +
            (period === 'pm' && Number.parseInt(hour) !== 12 ? 12 : 0),
            Number.parseInt(minute)
        ).getTime();
    }

    function toKebabCase(string) {
        return string
            .toLowerCase()
            .replaceAll(/\s+|_+/g, '-')
            .replaceAll(/[^\da-z-]+/g, '');
    }

    function getWeights() {
        const weights = {};

        const table =
            document.querySelector('[aria-label="Grading Period Weights"]') ||
            document.querySelector('[aria-label="Assignment Weights"]');

        // Scrape weights table for category/group names and percentages.
        for (const element of table.querySelectorAll('table tbody > tr')) {
            const group = element.querySelector('th').textContent;
            if (group === 'Total') continue;
            const weight =
                Number.parseFloat(element.querySelector('td').textContent.slice(0, 2)) /
                100;
            weights[group] = weight;
        }

        return weights;
    }

    function getAssignments() {
        const assignments = [];

        // Scrape assignments table for graded assignments.
        for (const assignment of document.querySelectorAll(
            '#grades_summary tr.assignment_graded.student_assignment'
        )) {
            let earned, available, title, group;

            const a = assignment.querySelector('th.title');
            title = a.querySelector('a').textContent;
            group = a.querySelector('div.context').textContent;

            const due = parseCanvasDate(
                assignment.querySelector('.due').textContent.trim()
            );
            const submitted = parseCanvasDate(
                assignment.querySelector('.submitted').textContent.trim()
            );

            const grades = assignment.querySelector('td.assignment_score span.grade');

            // Submitted but not yet graded
            if (grades.querySelector('.submission_icon')) continue;

            // Complete or incomplete
            if (grades.querySelector('.graded_icon')) {
                earned = Number.parseFloat(
                    assignment.querySelector('.original_points').textContent.trim()
                );
                available = earned;
            } else {
                const score = [...grades.childNodes]
                    .find(
                        (node) =>
                            node.nodeType === Node.TEXT_NODE && node.textContent.trim() !== ''
                    )
                    ?.textContent.trim();

                if (
                    score.includes('%') ||
                    !grades.nextElementSibling.textContent.includes('/')
                ) {
                    earned = Number.parseFloat(score.replace('%', ''));
                    available = 100;
                } else {
                    earned = Number.parseFloat(score);
                    if (typeof earned !== 'number' || Number.isNaN(earned)) continue;

                    available = Number.parseFloat(
                        grades.nextElementSibling.textContent.replace('/', '').trim()
                    );
                }
            }

            let countsTowardFinalGrade =
                assignment
                    .querySelector(
                        '[aria-label="This assignment does not count toward the final grade."]'
                    )
                    .getAttribute('style') === 'visibility: hidden;';

            const comments = [];
            const table =
                assignment.nextElementSibling.nextElementSibling.nextElementSibling.querySelector(
                    'td > table > tbody'
                );
            if (table) {
                for (const element of table.querySelectorAll('tr')) {
                    let [comment, details] = element.querySelectorAll('td');
                    let text = comment.querySelector('span').textContent;
                    let [name, ...date] = details.textContent.trim().split(',');
                    date = parseCanvasDate(date.join(',').trim());
                    comments.push({
                        text,
                        name: name.trim(),
                        date,
                    });
                }
            }

            assignments.push({
                earned,
                available,
                countsTowardFinalGrade,
                title,
                group,
                due,
                submitted,
                comments,
            });
        }

        return assignments;
    }

    function calculate() {
        const weights = getWeights();
        const assignments = getAssignments();

        if (assignments.length === 0) {
            console.warn('No graded assignments found!');
            return;
        }

        /* eslint-disable unicorn/prevent-abbreviations, unicorn/no-array-reduce */
        // Convert assignments array into an object of type { [category]: { totalEarned: number, totalAvailable: number }].
        const totalsPerGroup = assignments
            .filter((assignment) => assignment.countsTowardFinalGrade)
            .reduce((acc, { group, earned, available }) => {
                acc[group] = acc[group] || { totalEarned: 0, totalAvailable: 0 };
                acc[group].totalEarned += earned;
                acc[group].totalAvailable += available;
                return acc;
            }, {});
        /* eslint-enable */

        // Convert available out of total for each group into percentage values.
        const groupPercentages = {};
        for (const group in totalsPerGroup) {
            const { totalEarned, totalAvailable } = totalsPerGroup[group];
            groupPercentages[group] = (totalEarned / totalAvailable) * 100 || undefined;
        }

        let grade = 0;
        if (Object.entries(weights).length === 0) {
            // No weights, so we can just take total earned and available combined from all groups and get the percentage.
            console.log('Assignment groups / categories are not weighted.');
            let totalAvailable = 0;
            let totalEarned = 0;
            for (const group of Object.values(totalsPerGroup)) {
                totalEarned += group.totalEarned;
                totalAvailable += group.totalAvailable;
            }
            grade = (totalEarned / totalAvailable) * 100;
        } else {
            // Weights, so multiply each group's percentage by that group's weight and add to total, while keeping in mind that with some groups lacking assignments not all weights will be used (so use sum of weights given as denominator).
            let totalWeights = 0;
            for (const group in groupPercentages) {
                grade += groupPercentages[group] * weights[group];
                totalWeights += weights[group];
            }
            grade = grade / totalWeights;
        }

        return { grade: grade.toFixed(2), assignments };
    }

    const result = calculate();

    if (result) {
        console.log(result);
        (
            document.querySelector('#student-grades-final') ||
            document.querySelector('.student_assignment.final_grade')
        ).outerHTML = `<div class="student_assignment final_grade">Total: <span class="grade">${result.grade}%</span></div>`;
    }
}
var checkGradeManual = function checkGradeManual(link) {
    var loadLink = window.open(link);
    if (loadLink) {
        loadLink.onload = function () {
            var script = loadLink.document.createElement("script");
            script.textContent = getActualGrade1;
            loadLink.document.body.appendChild(script);
            loadLink.eval("getActualGrade1()");
            console.log("done");
        };
    }
}
var getGrades = function getGrades() {
    localStorage.setItem("gradesRecieved", 0);
    var amountofCourses = ((document.getElementsByTagName("tr").length) - 1);
    var courses = document.getElementsByTagName("tr");
    for (var x = 0; x < amountofCourses; x++) {
        localStorage.removeItem(courses[x].innerHTML.split('href="')[1].split('">')[0]);
        function getGrade() {
            var courseLink = `${window.location.href.split("/grades")[0]}/${courses[x].innerHTML.split('href="')[1].split('">')[0]}`;
            var loadCourse = window.open(courseLink);
            if (loadCourse) {
                loadCourse.onload = function () {
                    var script = loadCourse.document.createElement("script");
                    script.textContent = getActualGrade;
                    loadCourse.document.body.appendChild(script);
                    loadCourse.eval("getActualGrade()");
                    console.log("done");
                };
            }
        }
        getGrade();
    }

    setTimeout(function () {
        function setGrade() {
            for (var x = 0; x < amountofCourses; x++) {
                document.querySelector(`#content > table > tbody > tr:nth-child(${x + 1}) > td.percent`).innerHTML = `<a onclick="checkGradeManual('${courses[x].innerHTML.split('href="')[1].split('">')[0]}')"> ${localStorage.getItem(courses[x].innerHTML.split('href="')[1].split('">')[0])}`;
            }
        }
        function checkGradesRecieved() {
            if (localStorage.getItem("gradesRecieved") == 7) {
                setGrade();
            } else {
                setTimeout(function () {
                    checkGradesRecieved();
                }, 250)
            }
        }
        checkGradesRecieved();
    }, 100)
};
li.onclick = function openGrades() {
    var gradesLink = "https://platteco.instructure.com/grades";
    var loadGrades = window.open(gradesLink);
    if (loadGrades) {
        loadGrades.onload = function () {
            var script = loadGrades.document.createElement("script");
            script.textContent = getGrades;
            loadGrades.document.body.appendChild(script);
            var script1 = loadGrades.document.createElement("script");
            script1.textContent = getActualGrade;
            loadGrades.document.body.appendChild(script1);
            var script2 = loadGrades.document.createElement("script");
            script2.textContent = getActualGrade1;
            loadGrades.document.body.appendChild(script2);
            var script3 = loadGrades.document.createElement("script");
            script3.textContent = checkGradeManual;
            loadGrades.document.body.appendChild(script3);
            loadGrades.eval("getGrades()");
        };
    }
}
document.getElementById("menu").appendChild(li);
