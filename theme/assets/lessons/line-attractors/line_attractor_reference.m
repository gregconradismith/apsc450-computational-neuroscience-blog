% Deterministic point/line-attractor reference example for APSC 450.
% Four-dimensional linear model with an explicit spectrum.
% x is a signed abstract state, not a literal firing rate.
% Model time t and tau are in seconds; M is dimensionless.
clear; close all; clc
tau = 1;
t = linspace(0,12,601);
Q = [1 1 1 1; 1 -1 1 -1; 1 1 -1 -1; 1 -1 -1 1]/2;
example = 'line'; % choose 'line' or 'point'
switch example
    case 'line'
        lambda = [0; -1; -2; -3];
    case 'point'
        lambda = [-0.5; -1; -2; -3];
    otherwise
        error('Choose either line or point.')
end
% lambda contains eigenvalues of M=W-I, not of I-W.
M = Q*diag(lambda)*Q';
xstar = [0.2; -0.1; 0.3; 0];
b = -M*xstar; % compatible input: xstar is a fixed point
q = Q(:,1);   % null direction only in the line example
assert(norm(Q'*Q-eye(4),'fro') < 1e-12)
if strcmp(example,'line')
    assert(norm(M*q) < 1e-12)
end
assert(norm(M*xstar+b) < 1e-12)

% Columns are initial coordinates in the orthonormal eigenmode basis.
starts = [-1.5 -0.5 0.5 1.5; 1 -1 0.6 -0.6; ...
          0.5 0.2 -0.7 0.7; -0.3 0.5 0.2 -0.2];
for k=1:size(starts,2)
    x = zeros(4,length(t));
    for j=1:length(t)
        % Exact modal solution; no time-step stability or rejection loop.
        x(:,j) = xstar + Q*(exp(lambda*t(j)/tau).*starts(:,k));
    end
    plot3(x(1,:),x(2,:),x(3,:),'LineWidth',2); hold on
    plot3(x(1,end),x(2,end),x(3,end),'o','MarkerSize',7); hold on
end
if strcmp(example,'line')
    c = [-2 2];
    fixedLine = xstar + q*c;
    plot3(fixedLine(1,:),fixedLine(2,:),fixedLine(3,:),'k--','LineWidth',1.5)
else
    % The point example has only one fixed point, not a line of equilibria.
    plot3(xstar(1),xstar(2),xstar(3),'kd','MarkerSize',9,'MarkerFaceColor','k')
end
xlabel('x_1 (arbitrary units)'); ylabel('x_2 (arbitrary units)')
zlabel('x_3 (arbitrary units)'); grid on; view(3)
title(sprintf('Projection of a four-dimensional %s-attractor model',example))

% In the line example, the line is attracting as a set. Individual points are
% not asymptotically stable: a neutral displacement changes the stored state.
% In the point example, every trajectory approaches the unique xstar.
