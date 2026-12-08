use chrono::{Duration, Local, SecondsFormat, TimeZone, Utc};
use taskmaster_core::{Error, NewTask, Status, Task, TaskFilter, TaskPatch, TaskService, View};

fn service() -> TaskService {
    TaskService::in_memory().expect("in-memory database")
}

fn create(service: &mut TaskService, title: &str) -> Task {
    service
        .create(
            NewTask {
                title: title.to_owned(),
                notes: None,
                priority: None,
                due_at: None,
            },
            "user",
        )
        .expect("create task")
}

fn titles(tasks: &[Task]) -> Vec<&str> {
    tasks.iter().map(|task| task.title.as_str()).collect()
}

fn local_noon(day_offset: i64) -> String {
    let date = (Local::now() + Duration::days(day_offset)).date_naive();
    let noon = date.and_hms_opt(12, 0, 0).expect("noon is valid");
    Local
        .from_local_datetime(&noon)
        .earliest()
        .expect("local noon exists")
        .with_timezone(&Utc)
        .to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[test]
fn create_and_list_in_manual_order() {
    let mut svc = service();
    create(&mut svc, "first");
    create(&mut svc, "second");
    create(&mut svc, "third");

    let tasks = svc.list(&TaskFilter::default()).unwrap();
    assert_eq!(titles(&tasks), ["first", "second", "third"]);
    assert!(tasks[0].sort_order < tasks[1].sort_order);
    assert!(tasks[1].sort_order < tasks[2].sort_order);
    assert_eq!(tasks[0].rev, 0);
    assert_eq!(tasks[0].created_by, "user");
}

#[test]
fn create_trims_title_and_rejects_empty() {
    let mut svc = service();
    let task = svc
        .create(
            NewTask {
                title: "  padded title  ".into(),
                notes: None,
                priority: None,
                due_at: None,
            },
            "user",
        )
        .unwrap();
    assert_eq!(task.title, "padded title");

    let error = svc
        .create(
            NewTask {
                title: "   ".into(),
                notes: None,
                priority: None,
                due_at: None,
            },
            "user",
        )
        .unwrap_err();
    assert!(matches!(error, Error::Invalid(_)));
}

#[test]
fn create_rejects_invalid_priority_and_due_date() {
    let mut svc = service();
    let bad_priority = svc
        .create(
            NewTask {
                title: "task".into(),
                notes: None,
                priority: Some(4),
                due_at: None,
            },
            "user",
        )
        .unwrap_err();
    assert!(matches!(bad_priority, Error::Invalid(_)));

    let bad_due = svc
        .create(
            NewTask {
                title: "task".into(),
                notes: None,
                priority: None,
                due_at: Some("tomorrow".into()),
            },
            "user",
        )
        .unwrap_err();
    assert!(matches!(bad_due, Error::Invalid(_)));
}

#[test]
fn update_applies_fields_and_bumps_rev() {
    let mut svc = service();
    let task = create(&mut svc, "draft");

    let updated = svc
        .update(
            &task.id,
            TaskPatch {
                rev: task.rev,
                title: Some("final".into()),
                notes: Some("with notes".into()),
                priority: Some(3),
                due_at: Some(local_noon(2)),
                ..Default::default()
            },
            "user",
        )
        .unwrap();

    assert_eq!(updated.title, "final");
    assert_eq!(updated.notes, "with notes");
    assert_eq!(updated.priority, 3);
    assert!(updated.due_at.is_some());
    assert_eq!(updated.rev, task.rev + 1);
    assert!(updated.updated_at >= task.updated_at);
}

#[test]
fn update_rejects_stale_revision() {
    let mut svc = service();
    let task = create(&mut svc, "draft");
    let updated = svc
        .update(
            &task.id,
            TaskPatch {
                rev: task.rev,
                title: Some("renamed".into()),
                ..Default::default()
            },
            "user",
        )
        .unwrap();

    let error = svc
        .update(
            &task.id,
            TaskPatch {
                rev: task.rev,
                notes: Some("stale write".into()),
                ..Default::default()
            },
            "user",
        )
        .unwrap_err();

    match error {
        Error::Conflict(current) => {
            assert_eq!(current.rev, updated.rev);
            assert_eq!(current.title, "renamed");
        }
        other => panic!("expected conflict, got {other:?}"),
    }
}

#[test]
fn status_transitions_track_completed_at() {
    let mut svc = service();
    let task = create(&mut svc, "ship it");

    let doing = svc
        .set_status(&task.id, Status::Doing, task.rev, "user")
        .unwrap();
    assert_eq!(doing.status, Status::Doing);
    assert!(doing.completed_at.is_none());

    let done = svc
        .set_status(&task.id, Status::Done, doing.rev, "user")
        .unwrap();
    assert_eq!(done.status, Status::Done);
    assert!(done.completed_at.is_some());

    let reopened = svc
        .set_status(&task.id, Status::Todo, done.rev, "user")
        .unwrap();
    assert_eq!(reopened.status, Status::Todo);
    assert!(reopened.completed_at.is_none());
}

#[test]
fn archive_hides_from_inbox_and_is_idempotent() {
    let mut svc = service();
    let task = create(&mut svc, "old task");

    let archived = svc.archive(&task.id, task.rev, "user").unwrap();
    assert!(archived.archived_at.is_some());
    assert_eq!(archived.rev, task.rev + 1);

    assert!(svc.list(&TaskFilter::default()).unwrap().is_empty());

    let archived_view = svc
        .list(&TaskFilter {
            view: View::Archived,
            query: None,
        })
        .unwrap();
    assert_eq!(titles(&archived_view), ["old task"]);

    let again = svc.archive(&task.id, archived.rev, "user").unwrap();
    assert_eq!(again.rev, archived.rev, "second archive must not bump rev");
}

#[test]
fn today_view_includes_overdue_and_today_but_not_tomorrow() {
    let mut svc = service();
    let overdue = svc
        .create(
            NewTask {
                title: "overdue".into(),
                notes: None,
                priority: None,
                due_at: Some(local_noon(-1)),
            },
            "user",
        )
        .unwrap();
    let today = svc
        .create(
            NewTask {
                title: "today".into(),
                notes: None,
                priority: None,
                due_at: Some(local_noon(0)),
            },
            "user",
        )
        .unwrap();
    svc.create(
        NewTask {
            title: "tomorrow".into(),
            notes: None,
            priority: None,
            due_at: Some(local_noon(1)),
        },
        "user",
    )
    .unwrap();
    create(&mut svc, "no due date");

    let tasks = svc
        .list(&TaskFilter {
            view: View::Today,
            query: None,
        })
        .unwrap();

    assert_eq!(titles(&tasks), ["overdue", "today"]);
    assert_eq!(tasks[0].id, overdue.id);
    assert_eq!(tasks[1].id, today.id);
}

#[test]
fn search_matches_title_and_notes_case_insensitively() {
    let mut svc = service();
    svc.create(
        NewTask {
            title: "Buy Milk".into(),
            notes: Some("2%".into()),
            priority: None,
            due_at: None,
        },
        "user",
    )
    .unwrap();
    svc.create(
        NewTask {
            title: "Write report".into(),
            notes: Some("compare milk prices".into()),
            priority: None,
            due_at: None,
        },
        "user",
    )
    .unwrap();
    create(&mut svc, "unrelated");

    let tasks = svc
        .list(&TaskFilter {
            view: View::Inbox,
            query: Some("MILK".into()),
        })
        .unwrap();
    assert_eq!(titles(&tasks), ["Buy Milk", "Write report"]);
}

#[test]
fn reorder_before_and_after_moves_tasks() {
    let mut svc = service();
    let a = create(&mut svc, "a");
    let b = create(&mut svc, "b");
    let c = create(&mut svc, "c");

    svc.reorder(&c.id, Some(&b.id), None, "user").unwrap();
    assert_eq!(
        titles(&svc.list(&TaskFilter::default()).unwrap()),
        ["a", "c", "b"]
    );

    svc.reorder(&a.id, None, Some(&c.id), "user").unwrap();
    assert_eq!(
        titles(&svc.list(&TaskFilter::default()).unwrap()),
        ["c", "a", "b"]
    );

    let moved = svc.get(&a.id).unwrap().unwrap();
    assert_eq!(moved.rev, 1);
    assert_eq!(moved.updated_by, "user");
}

#[test]
fn reorder_adjacent_task_is_a_noop() {
    let mut svc = service();
    let a = create(&mut svc, "a");
    let b = create(&mut svc, "b");
    let c = create(&mut svc, "c");

    let result = svc.reorder(&c.id, None, Some(&b.id), "user").unwrap();
    assert_eq!(result.rev, 0, "no-op must not bump revision");
    assert_eq!(
        titles(&svc.list(&TaskFilter::default()).unwrap()),
        ["a", "b", "c"]
    );
    assert_eq!(a.rev, 0);
}

#[test]
fn reorder_requires_exactly_one_neighbor() {
    let mut svc = service();
    let a = create(&mut svc, "a");
    let b = create(&mut svc, "b");

    assert!(matches!(
        svc.reorder(&a.id, None, None, "user").unwrap_err(),
        Error::Invalid(_)
    ));
    assert!(matches!(
        svc.reorder(&a.id, Some(&b.id), Some(&b.id), "user")
            .unwrap_err(),
        Error::Invalid(_)
    ));
    assert!(matches!(
        svc.reorder(&a.id, Some(&a.id), None, "user").unwrap_err(),
        Error::Invalid(_)
    ));
}

#[test]
fn reorder_renormalizes_after_many_midpoint_inserts() {
    let mut svc = service();
    create(&mut svc, "first");
    let last = create(&mut svc, "last");

    for _ in 0..40 {
        let inserted = create(&mut svc, "inserted");
        svc.reorder(&inserted.id, Some(&last.id), None, "user")
            .unwrap();
    }

    let tasks = svc.list(&TaskFilter::default()).unwrap();
    assert_eq!(tasks.first().unwrap().title, "first");
    assert_eq!(tasks.last().unwrap().title, "last");
    assert_eq!(tasks.len(), 42);
    for pair in tasks.windows(2) {
        assert!(
            pair[0].sort_order < pair[1].sort_order,
            "ranks must stay strictly ordered"
        );
    }
}

#[test]
fn view_counts_match_each_view() {
    let mut svc = service();
    create(&mut svc, "inbox only");

    let doing = create(&mut svc, "in progress");
    svc.set_status(&doing.id, Status::Doing, doing.rev, "user")
        .unwrap();

    let done = create(&mut svc, "finished");
    svc.set_status(&done.id, Status::Done, done.rev, "user")
        .unwrap();

    svc.create(
        NewTask {
            title: "overdue".into(),
            notes: None,
            priority: None,
            due_at: Some(local_noon(-2)),
        },
        "user",
    )
    .unwrap();

    let archived = create(&mut svc, "archived");
    svc.archive(&archived.id, archived.rev, "user").unwrap();

    let counts = svc.counts().unwrap();
    assert_eq!(counts.inbox, 4);
    assert_eq!(counts.today, 1);
    assert_eq!(counts.doing, 1);
    assert_eq!(counts.done, 1);
    assert_eq!(counts.archived, 1);
}

#[test]
fn view_counts_are_zero_on_an_empty_database() {
    let svc = service();
    let counts = svc.counts().unwrap();
    assert_eq!(counts, taskmaster_core::ViewCounts::default());
}

#[test]
fn persists_across_reopen_and_reruns_migrations_safely() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("taskmaster.db");

    {
        let mut svc = TaskService::open(&path).unwrap();
        create(&mut svc, "persisted");
    }

    {
        let mut svc = TaskService::open(&path).unwrap();
        assert_eq!(
            titles(&svc.list(&TaskFilter::default()).unwrap()),
            ["persisted"]
        );
        create(&mut svc, "second");
    }

    let svc = TaskService::open(&path).unwrap();
    assert_eq!(
        titles(&svc.list(&TaskFilter::default()).unwrap()),
        ["persisted", "second"]
    );
}
